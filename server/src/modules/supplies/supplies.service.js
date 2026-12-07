const Product = require("../../models/Product.model");
const Supply = require("../../models/Supply.model");
const StockMovement = require("../../models/StockMovement.model");
const PriceHistory = require("../../models/PriceHistory.model");
const AuditLog = require("../../models/AuditLog.model");
const { nextNumber } = require("../../models/Counter.model");
const { withTransaction } = require("../../lib/transaction");
const { AppError, ERROR_CODES, notFound } = require("../../lib/errors");
const { computeSupply, weightedAverageCost, PricingError } = require("@gstock/shared");

const round4 = (n) => Math.round(n * 10000) / 10000;

/**
 * Vérifie les lignes contre les produits du commerce et calcule la
 * répartition des frais. Les montants viennent UNIQUEMENT de ce calcul.
 */
async function resolve(structureId, body, session) {
  const ids = [...new Set(body.lines.map((l) => l.productId))];
  const products = await Product.find({ _id: { $in: ids }, structureId }).session(session || null);
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const lines = body.lines.map((l, i) => {
    const p = byId.get(l.productId);
    if (!p) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { [`lines.${i}.productId`]: "unknownOption" } });
    if (!p.active) throw new AppError(409, ERROR_CODES.PRODUCT_ARCHIVED, { productId: l.productId });
    const pk = p.packagings.id(l.packagingId);
    if (!pk || !pk.active) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { [`lines.${i}.packagingId`]: "unknownPackaging" } });
    return { ...l, product: p, packaging: pk };
  });
  let calc;
  try {
    calc = computeSupply(
      lines.map((l) => ({ qty: l.qty, qtyInBase: l.packaging.qtyInBase, unitPrice: l.unitPrice, manualCharges: l.manualCharges })),
      body.charges.map((c) => c.amount),
      body.allocationMethod
    );
  } catch (e) {
    if (e instanceof PricingError) throw new AppError(400, e.code === "ALLOCATION_MISMATCH" ? ERROR_CODES.ALLOCATION_MISMATCH : e.code, { fields: { [e.field]: e.code } });
    throw e;
  }
  return { lines, calc };
}

/** Calcul à blanc : part des frais, coût par unité, coût moyen après l'entrée. */
async function preview(structureId, body) {
  const { lines, calc } = await resolve(structureId, body);
  // Plusieurs lignes du même produit : le coût moyen se cumule dans l'ordre.
  const running = new Map();
  return {
    totals: calc.totals,
    lines: lines.map((l, i) => {
      const c = calc.lines[i];
      const key = String(l.product._id);
      const cur = running.get(key) || { qty: l.product.stock.qtyBase, avg: l.product.stock.avgCostBase };
      const avgAfter = weightedAverageCost({ stockQty: cur.qty, stockCost: cur.avg, inQty: c.qtyBase, inCost: c.unitCostBase });
      running.set(key, { qty: cur.qty + c.qtyBase, avg: avgAfter });
      return { productId: l.productId, packagingId: l.packagingId, ...c, avgCostBefore: cur.avg, avgCostAfter: avgAfter, stockAfter: cur.qty + c.qtyBase };
    }),
  };
}

async function create(structureId, userId, body) {
  // Déjà reçu (renvoi après coupure réseau, double appui) : on renvoie l'original.
  const existing = await Supply.findOne({ structureId, idempotencyKey: body.idempotencyKey });
  if (existing) return { supply: existing, replayed: true };

  try {
    const supply = await withTransaction(async (session) => {
      const { lines, calc } = await resolve(structureId, body, session);
      const number = await nextNumber(structureId, "APP", session);
      const date = body.date || new Date();
      const outLines = [];
      const history = [];

      for (const [i, l] of lines.entries()) {
        const c = calc.lines[i];
        // Relu à chaque ligne : deux lignes du même produit se cumulent correctement.
        const p = await Product.findOne({ _id: l.product._id, structureId }).session(session);
        const before = p.stock.avgCostBase;
        const after = weightedAverageCost({ stockQty: p.stock.qtyBase, stockCost: before, inQty: c.qtyBase, inCost: c.unitCostBase });
        const balance = p.stock.qtyBase + c.qtyBase;
        await Product.updateOne(
          { _id: p._id, structureId },
          {
            $inc: { "stock.qtyBase": c.qtyBase, version: 1 },
            $set: {
              "stock.avgCostBase": after,
              "stock.initialized": true,
              // Le conditionnement utilisé et l'unité de base sont figés (R-11b).
              "packagings.$[lk].locked": true,
              lastPurchase: {
                packagingId: l.packaging._id,
                unitPrice: l.unitPrice,
                qty: l.qty,
                charges: c.allocatedCharges ? [{ type: "TRANSPORT", amount: c.allocatedCharges }] : [],
                unitCostBase: c.unitCostBase,
                at: date,
              },
            },
          },
          { session, arrayFilters: [{ $or: [{ "lk._id": l.packaging._id }, { "lk.isBase": true }] }] }
        );
        outLines.push({
          productId: p._id,
          productName: p.name,
          packagingId: l.packaging._id,
          packagingLabel: l.packaging.isBase ? p.baseUnit.label : l.packaging.label,
          qty: l.qty,
          qtyInBase: l.packaging.qtyInBase,
          qtyBase: c.qtyBase,
          unitPrice: l.unitPrice,
          lineTotal: c.lineTotal,
          allocatedCharges: c.allocatedCharges,
          unitCostBase: c.unitCostBase,
          avgCostBefore: before,
          avgCostAfter: after,
          _balance: balance,
        });
        history.push({ structureId, productId: p._id, packagingId: l.packaging._id, kind: "PURCHASE", price: l.unitPrice, previousPrice: p.lastPurchase?.unitPrice, unitCostBase: c.unitCostBase, source: "SUPPLY", by: userId });
      }

      const [supply] = await Supply.create(
        [
          {
            structureId,
            number,
            supplierName: body.supplierName,
            note: body.note,
            date,
            lines: outLines.map(({ _balance, ...l }) => l),
            charges: body.charges,
            allocationMethod: body.allocationMethod,
            totals: calc.totals,
            idempotencyKey: body.idempotencyKey,
            createdBy: userId,
          },
        ],
        { session }
      );

      await StockMovement.insertMany(
        outLines.map((l) => ({
          structureId,
          productId: l.productId,
          type: "SUPPLY",
          qtyBase: l.qtyBase,
          packagingId: l.packagingId,
          packagingQty: l.qty,
          unitCostBase: l.unitCostBase,
          balanceAfter: l._balance,
          refType: "Supply",
          refId: supply._id,
          by: userId,
        })),
        { session }
      );
      await PriceHistory.insertMany(history.map((h) => ({ ...h, refId: supply._id })), { session });
      await AuditLog.create([{ structureId, actorId: userId, action: "SUPPLY_CREATE", entity: "Supply", entityId: supply._id, data: { number, total: calc.totals.grand } }], { session });
      return supply;
    });
    return { supply, replayed: false };
  } catch (e) {
    // Deux envois simultanés de la même clé : le second renvoie le premier.
    if (e.code === 11000 && /idempotencyKey/.test(e.message)) {
      return { supply: await Supply.findOne({ structureId, idempotencyKey: body.idempotencyKey }), replayed: true };
    }
    throw e;
  }
}

/**
 * Annulation par mouvements correctifs. Refusée si le stock actuel ne
 * contient plus ce qui est entré (déjà vendu) : le stock ne devient jamais négatif.
 */
async function cancel(structureId, userId, id, reason) {
  return withTransaction(async (session) => {
    const supply = await Supply.findOneAndUpdate(
      { _id: id, structureId, status: "POSTED" },
      { $set: { status: "CANCELLED", cancelReason: reason, cancelledBy: userId, cancelledAt: new Date() } },
      { new: true, session }
    );
    if (!supply) {
      const exists = await Supply.exists({ _id: id, structureId }).session(session);
      throw exists ? new AppError(409, ERROR_CODES.ALREADY_CANCELLED) : notFound();
    }
    for (const l of supply.lines) {
      const p = await Product.findOne({ _id: l.productId, structureId }).session(session);
      if (!p || p.stock.qtyBase < l.qtyBase) {
        throw new AppError(409, ERROR_CODES.INSUFFICIENT_STOCK, { productId: String(l.productId), productName: l.productName, available: p?.stock.qtyBase ?? 0, needed: l.qtyBase });
      }
      const remaining = p.stock.qtyBase - l.qtyBase;
      // On retire l'entrée du coût moyen ; sans stock restant, le dernier coût connu est gardé.
      const avg = remaining > 0 ? Math.max(0, round4((p.stock.qtyBase * p.stock.avgCostBase - l.qtyBase * l.unitCostBase) / remaining)) : p.stock.avgCostBase;
      const res = await Product.updateOne(
        { _id: p._id, structureId, "stock.qtyBase": { $gte: l.qtyBase } },
        { $inc: { "stock.qtyBase": -l.qtyBase, version: 1 }, $set: { "stock.avgCostBase": avg } },
        { session }
      );
      if (res.modifiedCount !== 1) throw new AppError(409, ERROR_CODES.INSUFFICIENT_STOCK, { productId: String(l.productId), productName: l.productName });
      await StockMovement.create(
        [{ structureId, productId: p._id, type: "SUPPLY_CANCEL", qtyBase: -l.qtyBase, packagingId: l.packagingId, packagingQty: l.qty, unitCostBase: l.unitCostBase, balanceAfter: remaining, refType: "Supply", refId: supply._id, reason, by: userId }],
        { session }
      );
    }
    await AuditLog.create([{ structureId, actorId: userId, action: "SUPPLY_CANCEL", entity: "Supply", entityId: supply._id, data: { reason } }], { session });
    return supply;
  });
}

async function list(structureId, { status, productId, limit, before }) {
  const filter = { structureId };
  if (status) filter.status = status;
  if (productId) filter["lines.productId"] = productId;
  if (before) filter.date = { $lt: before };
  const items = await Supply.find(filter).sort({ date: -1, _id: -1 }).limit(limit);
  return { items, next: items.length === limit ? items[items.length - 1].date : null };
}

async function get(structureId, id) {
  const s = await Supply.findOne({ _id: id, structureId });
  if (!s) throw notFound();
  return s;
}

module.exports = { preview, create, cancel, list, get };
