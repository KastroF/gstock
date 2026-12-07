const Product = require("../../models/Product.model");
const Sale = require("../../models/Sale.model");
const StockGap = require("../../models/StockGap.model");
const StockMovement = require("../../models/StockMovement.model");
const AuditLog = require("../../models/AuditLog.model");
const { nextNumber } = require("../../models/Counter.model");
const customers = require("../customers/customers.service");
const { withTransaction } = require("../../lib/transaction");
const { AppError, ERROR_CODES, notFound } = require("../../lib/errors");
const { weightedAverageCost } = require("@gstock/shared");

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Sort une ligne du stock (vente ou consommation d'une note de table).
 *  - En ligne : jamais de stock négatif (R-30) → INSUFFICIENT_STOCK.
 *  - Hors connexion : ce qui dépasse devient un écart à régulariser.
 * Renvoie la ligne figée (prix, coût), le mouvement et l'écart éventuel.
 */
async function takeLine(session, structureId, l, i, offline) {
  // Relu à chaque ligne : deux lignes du même produit se cumulent.
  const p = await Product.findOne({ _id: l.productId, structureId }).session(session);
  if (!p) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { [`lines.${i}.productId`]: "unknownOption" } });
  if (!p.active) throw new AppError(409, ERROR_CODES.PRODUCT_ARCHIVED, { productId: l.productId, productName: p.name });
  const pk = p.packagings.id(l.packagingId);
  if (!pk || !pk.active) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { [`lines.${i}.packagingId`]: "unknownPackaging" } });
  if (!pk.sellable) throw new AppError(409, ERROR_CODES.NOT_SELLABLE, { productId: l.productId, productName: p.name });
  const unitPrice = l.unitPrice ?? pk.salePrice;
  if (unitPrice == null) throw new AppError(409, ERROR_CODES.PRICE_REQUIRED, { productId: l.productId, productName: p.name });

  const qtyBase = l.qty * pk.qtyInBase;
  const available = p.stock.qtyBase;
  let taken = qtyBase;
  if (available < qtyBase) {
    if (!offline) {
      throw new AppError(409, ERROR_CODES.INSUFFICIENT_STOCK, { productId: l.productId, productName: p.name, available, needed: qtyBase, baseUnit: p.baseUnit.label });
    }
    taken = available;
  }
  const cost = p.stock.avgCostBase || 0;
  if (taken > 0) {
    const res = await Product.updateOne(
      { _id: p._id, structureId, "stock.qtyBase": { $gte: taken } },
      { $inc: { "stock.qtyBase": -taken, version: 1 }, $set: { "stock.initialized": true } },
      { session }
    );
    // Lu puis écrit dans la même transaction : un conflit relance la transaction.
    if (res.modifiedCount !== 1) throw new AppError(409, ERROR_CODES.INSUFFICIENT_STOCK, { productId: l.productId, productName: p.name });
  }
  return {
    line: {
      productId: p._id,
      productName: p.name,
      packagingId: pk._id,
      packagingLabel: pk.isBase ? p.baseUnit.label : pk.label,
      qty: l.qty,
      qtyInBase: pk.qtyInBase,
      qtyBase,
      unitPrice,
      catalogPrice: pk.salePrice,
      lineTotal: unitPrice * l.qty,
      unitCostBase: cost,
      cogs: round2(qtyBase * cost),
      shortageBase: qtyBase - taken,
    },
    move: taken > 0 ? { productId: p._id, qtyBase: -taken, packagingId: pk._id, packagingQty: l.qty, unitCostBase: cost, balanceAfter: available - taken } : null,
    gap: qtyBase > taken ? { productId: p._id, productName: p.name, baseUnitLabel: p.baseUnit.label, missingBase: qtyBase - taken, unitCostBase: cost } : null,
  };
}

/** Remet en stock ce qui était réellement sorti (annulation, retrait d'une note de table). */
async function restockLine(session, structureId, userId, l, ref, reason) {
  const back = l.qtyBase - (l.shortageBase || 0);
  if (back <= 0) return;
  const p = await Product.findOne({ _id: l.productId, structureId }).session(session);
  const avg = weightedAverageCost({ stockQty: p.stock.qtyBase, stockCost: p.stock.avgCostBase, inQty: back, inCost: l.unitCostBase });
  await Product.updateOne({ _id: p._id, structureId }, { $inc: { "stock.qtyBase": back, version: 1 }, $set: { "stock.avgCostBase": avg } }, { session });
  await StockMovement.create(
    [{ structureId, productId: p._id, type: "SALE_CANCEL", qtyBase: back, packagingId: l.packagingId, packagingQty: l.qty, unitCostBase: l.unitCostBase, balanceAfter: p.stock.qtyBase + back, refType: ref.type, refId: ref.id, reason, by: userId }],
    { session }
  );
}

/**
 * Enregistre une vente. Tout est recalculé ici (totaux, coût, marge).
 *  - En ligne : le stock ne devient jamais négatif (R-30) ; si un produit
 *    manque, toute la vente est refusée avec INSUFFICIENT_STOCK.
 *  - Hors connexion (envoyée plus tard) : la vente a eu lieu, on la garde ;
 *    ce qui dépasse le stock devient un « écart à régulariser ».
 */
async function create(structureId, userId, body) {
  const existing = await Sale.findOne({ structureId, idempotencyKey: body.idempotencyKey });
  if (existing) return { sale: existing, replayed: true };

  try {
    const sale = await withTransaction(async (session) => {
      const lines = [];
      const moves = [];
      const gaps = [];

      for (const [i, l] of body.lines.entries()) {
        const r = await takeLine(session, structureId, l, i, body.offline);
        lines.push(r.line);
        if (r.move) moves.push(r.move);
        if (r.gap) gaps.push(r.gap);
      }

      const subtotal = lines.reduce((a, l) => a + l.lineTotal, 0);
      if (body.discount > subtotal) throw new AppError(400, ERROR_CODES.INVALID_DISCOUNT, { fields: { discount: "INVALID_DISCOUNT" } });
      const total = subtotal - body.discount;
      const cogs = round2(lines.reduce((a, l) => a + l.cogs, 0));
      const payment = { method: body.payment.method };
      if (body.payment.method === "CASH" && body.payment.received != null) {
        if (body.payment.received < total) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { "payment.received": "INVALID_AMOUNT" } });
        payment.received = body.payment.received;
        payment.change = body.payment.received - total;
      }
      let customer = null;
      if (body.payment.method === "CREDIT") {
        customer = await customers.resolveForSale(session, structureId, body.payment);
        const paidNow = body.payment.paidNow || 0;
        if (paidNow > total) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { "payment.paidNow": "INVALID_AMOUNT" } });
        Object.assign(payment, { customerId: customer._id, customerName: customer.name, paidNow, credited: total - paidNow });
      }

      const [sale] = await Sale.create(
        [
          {
            structureId,
            number: await nextNumber(structureId, "V", session, 6),
            date: body.date || new Date(),
            lines,
            subtotal,
            discount: body.discount,
            total,
            cogs,
            grossMargin: round2(total - cogs),
            payment,
            offline: body.offline,
            idempotencyKey: body.idempotencyKey,
            soldBy: userId,
          },
        ],
        { session }
      );
      if (moves.length) {
        await StockMovement.insertMany(
          moves.map((m) => ({ ...m, structureId, type: "SALE", refType: "Sale", refId: sale._id, by: userId })),
          { session }
        );
      }
      if (customer && payment.credited > 0) {
        await customers.applyEntry(session, structureId, customer._id, payment.credited, { type: "CREDIT_SALE", saleId: sale._id, saleNumber: sale.number, by: userId });
      }
      if (gaps.length) {
        await StockGap.insertMany(gaps.map((g) => ({ ...g, structureId, saleId: sale._id, saleNumber: sale.number })), { session });
      }
      return sale;
    });
    return { sale, replayed: false };
  } catch (e) {
    if (e.code === 11000 && /idempotencyKey/.test(e.message)) {
      return { sale: await Sale.findOne({ structureId, idempotencyKey: body.idempotencyKey }), replayed: true };
    }
    throw e;
  }
}

/**
 * Annulation (R-43) : la vente reste visible, barrée ; la marchandise
 * réellement sortie revient en stock à son coût d'origine.
 */
async function cancel(structureId, userId, id, reason) {
  return withTransaction(async (session) => {
    const sale = await Sale.findOneAndUpdate(
      // Les ventes estimées d'un inventaire ne s'annulent pas une à une.
      { _id: id, structureId, status: "COMPLETED", source: "REALTIME" },
      { $set: { status: "CANCELLED", cancelReason: reason, cancelledBy: userId, cancelledAt: new Date() } },
      { new: true, session }
    );
    if (!sale) {
      const exists = await Sale.exists({ _id: id, structureId }).session(session);
      if (!exists) throw notFound();
      const cur = await Sale.findOne({ _id: id, structureId }).session(session);
      throw new AppError(409, cur.status === "CANCELLED" ? ERROR_CODES.ALREADY_CANCELLED : ERROR_CODES.INVALID_TRANSITION);
    }
    if (sale.payment.customerId && sale.payment.credited > 0) {
      await customers.applyEntry(session, structureId, sale.payment.customerId, -sale.payment.credited, { type: "SALE_CANCEL", saleId: sale._id, saleNumber: sale.number, note: reason, by: userId });
    }
    for (const l of sale.lines) await restockLine(session, structureId, userId, l, { type: "Sale", id: sale._id }, reason);
    // Les écarts nés de cette vente n'ont plus d'objet.
    await StockGap.updateMany({ structureId, saleId: sale._id, status: "OPEN" }, { $set: { status: "CANCELLED" } }, { session });
    await AuditLog.create([{ structureId, actorId: userId, action: "SALE_CANCEL", entity: "Sale", entityId: sale._id, data: { reason, total: sale.total } }], { session });
    return sale;
  });
}

async function list(structureId, { from, to, status, limit, before }) {
  const filter = { structureId };
  if (status) filter.status = status;
  if (from || to || before) {
    filter.date = {};
    if (from) filter.date.$gte = from;
    if (to) filter.date.$lt = to;
    if (before && (!to || before < to)) filter.date.$lt = before;
  }
  const items = await Sale.find(filter).sort({ date: -1, _id: -1 }).limit(limit);
  return { items, next: items.length === limit ? items[items.length - 1].date : null };
}

async function get(structureId, id) {
  const s = await Sale.findOne({ _id: id, structureId });
  if (!s) throw notFound();
  return s;
}

/** Chiffres d'une période (ventes annulées exclues) : CA, coût, marge brute, par moyen de paiement. */
async function summary(structureId, { from, to }) {
  const [agg] = await Sale.aggregate([
    { $match: { structureId, status: "COMPLETED", date: { $gte: from, $lt: to } } },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              count: { $sum: { $cond: [{ $eq: ["$source", "REALTIME"] }, 1, 0] } },
              revenue: { $sum: { $cond: [{ $eq: ["$source", "REALTIME"] }, "$total", 0] } },
              estimatedRevenue: { $sum: { $cond: [{ $eq: ["$source", "INVENTORY_ESTIMATE"] }, "$total", 0] } },
              cogs: { $sum: "$cogs" },
              discount: { $sum: "$discount" },
              credited: { $sum: { $ifNull: ["$payment.credited", 0] } },
            },
          },
        ],
        byPayment: [{ $group: { _id: "$payment.method", count: { $sum: 1 }, amount: { $sum: "$total" } } }],
        top: [
          { $unwind: "$lines" },
          { $group: { _id: "$lines.productId", name: { $first: "$lines.productName" }, qtyBase: { $sum: "$lines.qtyBase" }, revenue: { $sum: "$lines.lineTotal" } } },
          { $sort: { revenue: -1 } },
          { $limit: 5 },
        ],
      },
    },
  ]);
  const t = agg.totals[0] || { count: 0, revenue: 0, estimatedRevenue: 0, cogs: 0, discount: 0, credited: 0 };
  // Pertes, casse, consommation interne… valorisées au coût : des charges, pas du CA.
  const [loss] = await StockMovement.aggregate([
    { $match: { structureId, type: { $in: ["LOSS", "BREAKAGE", "INTERNAL_USE", "OTHER_OUT"] }, at: { $gte: from, $lt: to } } },
    { $group: { _id: null, value: { $sum: { $multiply: [{ $abs: "$qtyBase" }, "$unitCostBase"] } } } },
  ]);
  const [recv] = await require("../../models/Customer.model").aggregate([
    { $match: { structureId, balance: { $gt: 0 } } },
    { $group: { _id: null, total: { $sum: "$balance" } } },
  ]);
  return {
    count: t.count,
    revenue: t.revenue,
    estimatedRevenue: t.estimatedRevenue,
    cogs: round2(t.cogs),
    grossMargin: round2(t.revenue + t.estimatedRevenue - t.cogs),
    lossesValue: Math.round(loss?.value || 0),
    creditSales: t.credited,
    receivables: recv?.total || 0,
    discount: t.discount,
    byPayment: Object.fromEntries(agg.byPayment.filter((b) => b._id !== "NONE").map((b) => [b._id, { count: b.count, amount: b.amount }])),
    top: agg.top.map((x) => ({ productId: x._id, name: x.name, qtyBase: x.qtyBase, revenue: x.revenue })),
    openGaps: await StockGap.countDocuments({ structureId, status: "OPEN" }),
  };
}

async function listGaps(structureId, status = "OPEN") {
  return { items: await StockGap.find({ structureId, status }).sort({ createdAt: -1 }).limit(200) };
}

async function resolveGap(structureId, userId, id, { resolution, note }) {
  const g = await StockGap.findOneAndUpdate(
    { _id: id, structureId, status: "OPEN" },
    { $set: { status: "RESOLVED", resolution, note, resolvedBy: userId, resolvedAt: new Date() } },
    { new: true }
  );
  if (!g) throw notFound();
  return g;
}

module.exports = { create, cancel, list, get, summary, listGaps, resolveGap, takeLine, restockLine };
