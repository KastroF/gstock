const Tab = require("../../models/Tab.model");
const Sale = require("../../models/Sale.model");
const StockGap = require("../../models/StockGap.model");
const StockMovement = require("../../models/StockMovement.model");
const AuditLog = require("../../models/AuditLog.model");
const { nextNumber } = require("../../models/Counter.model");
const customers = require("../customers/customers.service");
const { takeLine, restockLine } = require("../sales/sales.service");
const { withTransaction } = require("../../lib/transaction");
const { AppError, ERROR_CODES, notFound } = require("../../lib/errors");

const round2 = (n) => Math.round(n * 100) / 100;
const totalOf = (lines) => lines.filter((l) => !l.removed).reduce((a, l) => a + l.lineTotal, 0);

async function find(session, structureId, clientId) {
  const tab = await Tab.findOne({ structureId, clientId }).session(session);
  if (!tab) throw notFound();
  return tab;
}
const assertOpen = (tab) => {
  if (tab.status !== "OPEN") throw new AppError(409, ERROR_CODES.TAB_CLOSED, { status: tab.status, saleNumber: tab.saleNumber });
};

const list = async (structureId, status = "OPEN") => ({
  items: await Tab.find({ structureId, status }).sort({ openedAt: status === "OPEN" ? 1 : -1 }).limit(status === "OPEN" ? 200 : 100),
});

/** Ouvre une note ; renvoyée telle quelle si ce clientId existe déjà (renvoi hors connexion). */
async function open(structureId, userId, { clientId, tableLabel, date }) {
  const existing = await Tab.findOne({ structureId, clientId });
  if (existing) return { tab: existing, replayed: true };
  try {
    const tab = await Tab.create({ structureId, clientId, tableLabel, openedAt: date || new Date(), openedBy: userId });
    return { tab, replayed: false };
  } catch (e) {
    if (e.code === 11000) return { tab: await Tab.findOne({ structureId, clientId }), replayed: true };
    throw e;
  }
}

/** Ajoute une consommation : elle sort du stock tout de suite (même règles qu'une vente). */
async function addLine(structureId, userId, clientId, body) {
  return withTransaction(async (session) => {
    const tab = await find(session, structureId, clientId);
    if (tab.lines.some((l) => l.lineId === body.lineId)) return { tab, replayed: true };
    assertOpen(tab);
    const r = await takeLine(session, structureId, body, 0, body.offline);
    const line = { ...r.line, lineId: body.lineId, addedAt: body.date || new Date(), offline: !!body.offline };
    const res = await Tab.updateOne(
      { _id: tab._id, status: "OPEN", "lines.lineId": { $ne: body.lineId } },
      { $push: { lines: line }, $inc: { total: line.lineTotal } },
      { session }
    );
    if (res.modifiedCount !== 1) throw new AppError(409, ERROR_CODES.TAB_CLOSED);
    if (r.move) await StockMovement.create([{ ...r.move, structureId, type: "SALE", refType: "Tab", refId: tab._id, by: userId }], { session });
    if (r.gap) await StockGap.create([{ ...r.gap, structureId, tabId: tab._id, tabLineId: body.lineId }], { session });
    return { tab: await Tab.findById(tab._id).session(session), replayed: false };
  });
}

/** Retire une consommation saisie par erreur : elle revient en stock. */
async function removeLine(structureId, userId, clientId, lineId) {
  return withTransaction(async (session) => {
    const tab = await find(session, structureId, clientId);
    const line = tab.lines.find((l) => l.lineId === lineId);
    if (!line) throw notFound();
    if (line.removed) return { tab };
    assertOpen(tab);
    const res = await Tab.updateOne(
      { _id: tab._id, status: "OPEN", lines: { $elemMatch: { lineId, removed: false } } },
      { $set: { "lines.$.removed": true, "lines.$.removedAt": new Date() }, $inc: { total: -line.lineTotal } },
      { session }
    );
    if (res.modifiedCount !== 1) return { tab: await Tab.findById(tab._id).session(session) };
    await restockLine(session, structureId, userId, line, { type: "Tab", id: tab._id }, "Retrait de la note");
    await StockGap.updateMany({ structureId, tabId: tab._id, tabLineId: lineId, status: "OPEN" }, { $set: { status: "CANCELLED" } }, { session });
    return { tab: await Tab.findById(tab._id).session(session) };
  });
}

/**
 * Encaisse la note : elle devient une vente (le stock est déjà sorti).
 * À crédit, le reste dû va sur la dette du client.
 */
async function pay(structureId, userId, clientId, body) {
  const done = await Sale.findOne({ structureId, idempotencyKey: body.idempotencyKey });
  if (done) return { tab: await Tab.findOne({ structureId, clientId }), sale: done, replayed: true };
  return withTransaction(async (session) => {
    const tab = await find(session, structureId, clientId);
    if (tab.status === "PAID") return { tab, sale: await Sale.findById(tab.saleId).session(session), replayed: true };
    assertOpen(tab);
    const lines = tab.lines.filter((l) => !l.removed);
    if (!lines.length) throw new AppError(409, ERROR_CODES.TAB_EMPTY);
    const subtotal = totalOf(lines);
    if (body.discount > subtotal) throw new AppError(400, ERROR_CODES.INVALID_DISCOUNT, { fields: { discount: "INVALID_DISCOUNT" } });
    const total = subtotal - body.discount;
    const cogs = round2(lines.reduce((a, l) => a + l.cogs, 0));
    const payment = { method: body.payment.method };
    if (body.payment.method === "CASH" && body.payment.received != null) {
      if (body.payment.received < total) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { "payment.received": "INVALID_AMOUNT" } });
      Object.assign(payment, { received: body.payment.received, change: body.payment.received - total });
    }
    let customer = null;
    if (body.payment.method === "CREDIT") {
      customer = await customers.resolveForSale(session, structureId, body.payment);
      const paidNow = body.payment.paidNow || 0;
      if (paidNow > total) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { "payment.paidNow": "INVALID_AMOUNT" } });
      Object.assign(payment, { customerId: customer._id, customerName: customer.name, paidNow, credited: total - paidNow });
    }
    const offline = !!body.offline || lines.some((l) => l.offline);
    const [sale] = await Sale.create(
      [
        {
          structureId,
          number: await nextNumber(structureId, "V", session, 6),
          date: body.date || new Date(),
          lines: lines.map(({ lineId, addedAt, removed, removedAt, offline: _o, ...l }) => l),
          subtotal,
          discount: body.discount,
          total,
          cogs,
          grossMargin: round2(total - cogs),
          payment,
          offline,
          tableLabel: tab.tableLabel,
          tabId: tab._id,
          idempotencyKey: body.idempotencyKey,
          soldBy: userId,
        },
      ],
      { session }
    );
    const res = await Tab.updateOne({ _id: tab._id, status: "OPEN" }, { $set: { status: "PAID", closedAt: new Date(), saleId: sale._id, saleNumber: sale.number } }, { session });
    if (res.modifiedCount !== 1) throw new AppError(409, ERROR_CODES.TAB_CLOSED);
    // Les mouvements et écarts de la note pointent désormais vers la vente.
    await StockMovement.updateMany({ structureId, refType: "Tab", refId: tab._id, type: "SALE" }, { $set: { refType: "Sale", refId: sale._id } }, { session });
    await StockGap.updateMany({ structureId, tabId: tab._id }, { $set: { saleId: sale._id, saleNumber: sale.number } }, { session });
    if (customer && payment.credited > 0) {
      await customers.applyEntry(session, structureId, customer._id, payment.credited, { type: "CREDIT_SALE", saleId: sale._id, saleNumber: sale.number, by: userId });
    }
    return { tab: await Tab.findById(tab._id).session(session), sale, replayed: false };
  });
}

/** Abandonne une note : tout ce qui avait été servi revient en stock. */
async function cancel(structureId, userId, clientId, reason) {
  return withTransaction(async (session) => {
    const tab = await find(session, structureId, clientId);
    if (tab.status === "CANCELLED") return { tab };
    assertOpen(tab);
    const res = await Tab.updateOne({ _id: tab._id, status: "OPEN" }, { $set: { status: "CANCELLED", closedAt: new Date(), cancelReason: reason, total: 0 } }, { session });
    if (res.modifiedCount !== 1) throw new AppError(409, ERROR_CODES.TAB_CLOSED);
    for (const l of tab.lines.filter((x) => !x.removed)) await restockLine(session, structureId, userId, l, { type: "Tab", id: tab._id }, reason);
    await StockGap.updateMany({ structureId, tabId: tab._id, status: "OPEN" }, { $set: { status: "CANCELLED" } }, { session });
    await AuditLog.create([{ structureId, actorId: userId, action: "TAB_CANCEL", entity: "Tab", entityId: tab._id, data: { reason, table: tab.tableLabel } }], { session });
    return { tab: await Tab.findById(tab._id).session(session) };
  });
}

module.exports = { list, open, addLine, removeLine, pay, cancel };
