const Customer = require("../../models/Customer.model");
const CustomerEntry = require("../../models/CustomerEntry.model");
const AuditLog = require("../../models/AuditLog.model");
const { withTransaction } = require("../../lib/transaction");
const { nameKey, escapeRegex } = require("../../lib/http");
const { AppError, ERROR_CODES, notFound } = require("../../lib/errors");

const duplicate = () => new AppError(409, ERROR_CODES.DUPLICATE_NAME, { fields: { name: "DUPLICATE_NAME" } });

/**
 * Écrit un mouvement de dette : solde mis à jour atomiquement ($inc) et
 * ligne de journal avec le solde obtenu. À appeler dans une transaction.
 */
async function applyEntry(session, structureId, customerId, amount, entry) {
  const c = await Customer.findOneAndUpdate(
    { _id: customerId, structureId },
    { $inc: { balance: amount }, $set: { lastActivityAt: new Date() } },
    { new: true, session }
  );
  if (!c) throw notFound();
  await CustomerEntry.create([{ structureId, customerId, amount, balanceAfter: c.balance, ...entry }], { session });
  return c;
}

/** Client d'une vente à crédit : par identifiant, ou retrouvé/créé par son nom (ventes hors connexion). */
async function resolveForSale(session, structureId, { customerId, customerName }) {
  if (customerId) {
    const c = await Customer.findOne({ _id: customerId, structureId }).session(session);
    if (!c) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { "payment.customerId": "unknownOption" } });
    return c;
  }
  if (!customerName || !customerName.trim()) throw new AppError(400, ERROR_CODES.CUSTOMER_REQUIRED, { fields: { "payment.customerName": "CUSTOMER_REQUIRED" } });
  return Customer.findOneAndUpdate(
    { structureId, nameKey: nameKey(customerName) },
    { $setOnInsert: { name: customerName.trim() }, $set: { active: true } },
    { upsert: true, new: true, session }
  );
}

async function list(structureId, { q, withDebt }) {
  const filter = { structureId, active: true };
  if (q) filter.nameKey = { $regex: escapeRegex(nameKey(q)) };
  if (withDebt) filter.balance = { $gt: 0 };
  const items = await Customer.find(filter).sort(withDebt ? { balance: -1 } : { name: 1 }).limit(500);
  const [agg] = await Customer.aggregate([
    { $match: { structureId, active: true, balance: { $gt: 0 } } },
    { $group: { _id: null, total: { $sum: "$balance" }, count: { $sum: 1 } } },
  ]);
  return { items, receivables: { total: agg?.total || 0, debtors: agg?.count || 0 } };
}

async function create(structureId, userId, body) {
  try {
    const c = await Customer.create({ structureId, ...body, nameKey: nameKey(body.name) });
    return c;
  } catch (e) {
    if (e.code === 11000) throw duplicate();
    throw e;
  }
}

async function update(structureId, id, body) {
  const set = { ...body };
  if (set.name) set.nameKey = nameKey(set.name);
  try {
    const c = await Customer.findOneAndUpdate({ _id: id, structureId }, { $set: set }, { new: true });
    if (!c) throw notFound();
    return c;
  } catch (e) {
    if (e.code === 11000) throw duplicate();
    throw e;
  }
}

async function get(structureId, id) {
  const c = await Customer.findOne({ _id: id, structureId });
  if (!c) throw notFound();
  const entries = await CustomerEntry.find({ structureId, customerId: id }).sort({ at: -1 }).limit(200);
  return { customer: c, entries };
}

/** Remboursement : jamais plus que la dette ; une même clé n'est comptée qu'une fois. */
async function pay(structureId, userId, id, { amount, method, note, idempotencyKey }) {
  const done = await CustomerEntry.findOne({ structureId, idempotencyKey });
  if (done) return { customer: await Customer.findOne({ _id: id, structureId }), entry: done, replayed: true };
  try {
    return await withTransaction(async (session) => {
      const c = await Customer.findOne({ _id: id, structureId }).session(session);
      if (!c) throw notFound();
      if (amount > c.balance) throw new AppError(409, ERROR_CODES.OVERPAYMENT, { balance: c.balance });
      const updated = await applyEntry(session, structureId, c._id, -amount, { type: "PAYMENT", method, note, idempotencyKey, by: userId });
      await AuditLog.create([{ structureId, actorId: userId, action: "CUSTOMER_PAYMENT", entity: "Customer", entityId: c._id, data: { amount, method } }], { session });
      const entry = await CustomerEntry.findOne({ structureId, idempotencyKey }).session(session);
      return { customer: updated, entry, replayed: false };
    });
  } catch (e) {
    if (e.code === 11000 && /idempotencyKey/.test(e.message)) {
      return { customer: await Customer.findOne({ _id: id, structureId }), entry: await CustomerEntry.findOne({ structureId, idempotencyKey }), replayed: true };
    }
    throw e;
  }
}

module.exports = { applyEntry, resolveForSale, list, create, update, get, pay };
