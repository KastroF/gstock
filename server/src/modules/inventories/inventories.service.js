const Product = require("../../models/Product.model");
const Inventory = require("../../models/Inventory.model");
const Sale = require("../../models/Sale.model");
const StockMovement = require("../../models/StockMovement.model");
const AuditLog = require("../../models/AuditLog.model");
const { nextNumber } = require("../../models/Counter.model");
const { withTransaction } = require("../../lib/transaction");
const { AppError, ERROR_CODES, notFound } = require("../../lib/errors");
const { GAP_REASONS } = require("@gstock/shared");

const round2 = (n) => Math.round(n * 100) / 100;
const lineOf = (p) => ({ productId: p._id, productName: p.name, baseUnitLabel: p.baseUnit.label, theoreticalBase: p.stock.qtyBase });

/** Ouvre un inventaire (ou renvoie le brouillon en cours : un seul à la fois). */
async function open(structureId, userId, { scope, productIds }) {
  const draft = await Inventory.findOne({ structureId, status: "DRAFT" });
  if (draft) return { inventory: draft, existing: true };
  const filter = { structureId, active: true };
  if (scope === "PARTIAL") filter._id = { $in: productIds || [] };
  const products = await Product.find(filter).sort({ name: 1 });
  try {
    const inv = await withTransaction(async (session) => {
      const [inv] = await Inventory.create(
        [{ structureId, number: await nextNumber(structureId, "INV", session), scope, lines: products.map(lineOf), createdBy: userId }],
        { session }
      );
      return inv;
    });
    return { inventory: inv, existing: false };
  } catch (e) {
    if (e.code === 11000) return { inventory: await Inventory.findOne({ structureId, status: "DRAFT" }), existing: true };
    throw e;
  }
}

/** Enregistre le comptage en cours (on peut compter en plusieurs fois). */
async function saveCounts(structureId, id, counts) {
  const inv = await Inventory.findOne({ _id: id, structureId, status: "DRAFT" });
  if (!inv) throw notFound();
  for (const c of counts) {
    let line = inv.lines.find((l) => String(l.productId) === c.productId);
    if (!line) {
      // Inventaire partiel : on peut ajouter un produit oublié.
      const p = await Product.findOne({ _id: c.productId, structureId, active: true });
      if (!p) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { productId: "unknownOption" } });
      inv.lines.push(lineOf(p));
      line = inv.lines[inv.lines.length - 1];
    }
    line.countedBase = c.countedBase === null ? undefined : c.countedBase;
  }
  await inv.save();
  return inv;
}

/**
 * Valide l'inventaire. Pour chaque produit compté :
 *  - écart = compté − stock réel du moment ;
 *  - un manque est ventilé (ventes estimées, pertes, casse, consommation,
 *    autre) et la somme doit égaler le manque (R-51) ;
 *  - un surplus devient un ajustement positif (R-53).
 * Si le stock a bougé depuis que le commerçant a vu l'écart (vente
 * pendant le comptage), on refuse avec les nouveaux chiffres : pas de devinette.
 */
async function validate(structureId, userId, id, body) {
  return withTransaction(async (session) => {
    const inv = await Inventory.findOne({ _id: id, structureId, status: "DRAFT" }).session(session);
    if (!inv) throw notFound();
    const given = new Map(body.lines.map((l) => [l.productId, l]));
    const counted = inv.lines.filter((l) => l.countedBase != null);
    if (!counted.length) throw new AppError(400, ERROR_CODES.NOTHING_COUNTED);

    const saleLines = [];
    const moves = [];
    const stale = [];
    const totals = { countedProducts: counted.length, estimatedSalesValue: 0, lossesValue: 0, surplusValue: 0 };

    for (const line of counted) {
      const p = await Product.findOne({ _id: line.productId, structureId }).session(session);
      if (!p) continue;
      const theoretical = p.stock.qtyBase;
      const diff = line.countedBase - theoretical;
      const g = given.get(String(line.productId)) || {};
      if (g.theoreticalBase != null && g.theoreticalBase !== theoretical) {
        stale.push({ productId: String(p._id), productName: p.name, theoreticalBase: theoretical });
        continue;
      }
      const cost = p.stock.avgCostBase || 0;
      const bd = Object.fromEntries(GAP_REASONS.map((r) => [r, (g.breakdown && g.breakdown[r]) || 0]));
      line.theoreticalBase = theoretical;
      line.diffBase = diff;
      line.unitCostBase = cost;
      line.note = g.note;

      if (diff < 0) {
        const sum = GAP_REASONS.reduce((a, r) => a + bd[r], 0);
        if (sum !== -diff) throw new AppError(400, ERROR_CODES.BREAKDOWN_MISMATCH, { productId: String(p._id), productName: p.name, missing: -diff, given: sum });
        line.breakdown = bd;
        let balance = theoretical;
        for (const r of GAP_REASONS) {
          if (!bd[r]) continue;
          balance -= bd[r];
          moves.push({ productId: p._id, type: r, qtyBase: -bd[r], unitCostBase: cost, balanceAfter: balance, reason: g.note });
        }
        if (bd.ESTIMATED_SALE) {
          const base = p.packagings.find((x) => x.isBase);
          if (base.salePrice == null) throw new AppError(409, ERROR_CODES.PRICE_REQUIRED, { productId: String(p._id), productName: p.name });
          line.unitPriceBase = base.salePrice;
          saleLines.push({
            productId: p._id,
            productName: p.name,
            packagingId: base._id,
            packagingLabel: p.baseUnit.label,
            qty: bd.ESTIMATED_SALE,
            qtyInBase: 1,
            qtyBase: bd.ESTIMATED_SALE,
            unitPrice: base.salePrice,
            catalogPrice: base.salePrice,
            lineTotal: base.salePrice * bd.ESTIMATED_SALE,
            unitCostBase: cost,
            cogs: round2(bd.ESTIMATED_SALE * cost),
          });
          totals.estimatedSalesValue += base.salePrice * bd.ESTIMATED_SALE;
        }
        totals.lossesValue += Math.round((-diff - bd.ESTIMATED_SALE) * cost);
      } else if (diff > 0) {
        moves.push({ productId: p._id, type: "INVENTORY_ADJUST", qtyBase: diff, unitCostBase: cost, balanceAfter: line.countedBase, reason: g.note });
        totals.surplusValue += Math.round(diff * cost);
      }
      if (diff !== 0) {
        // Garde-fou : le stock n'a pas bougé entre la lecture et l'écriture.
        const res = await Product.updateOne(
          { _id: p._id, structureId, "stock.qtyBase": theoretical },
          { $set: { "stock.qtyBase": line.countedBase, "stock.initialized": true }, $inc: { version: 1 } },
          { session }
        );
        if (res.modifiedCount !== 1) stale.push({ productId: String(p._id), productName: p.name });
      }
    }
    if (stale.length) throw new AppError(409, ERROR_CODES.INVENTORY_STALE, { products: stale });

    let saleId;
    if (saleLines.length) {
      const subtotal = saleLines.reduce((a, l) => a + l.lineTotal, 0);
      const cogs = round2(saleLines.reduce((a, l) => a + l.cogs, 0));
      const [sale] = await Sale.create(
        [
          {
            structureId,
            number: await nextNumber(structureId, "V", session, 6),
            date: new Date(),
            lines: saleLines,
            subtotal,
            total: subtotal,
            cogs,
            grossMargin: round2(subtotal - cogs),
            payment: { method: "NONE" },
            source: "INVENTORY_ESTIMATE",
            inventoryId: inv._id,
            idempotencyKey: `inventory-${inv._id}`,
            soldBy: userId,
          },
        ],
        { session }
      );
      saleId = sale._id;
    }
    if (moves.length) {
      await StockMovement.insertMany(
        moves.map((m) => ({ ...m, structureId, refType: "Inventory", refId: inv._id, by: userId })),
        { session }
      );
    }
    inv.status = "VALIDATED";
    inv.totals = totals;
    inv.saleId = saleId;
    inv.validatedBy = userId;
    inv.validatedAt = new Date();
    await inv.save({ session });
    await AuditLog.create([{ structureId, actorId: userId, action: "INVENTORY_VALIDATE", entity: "Inventory", entityId: inv._id, data: totals }], { session });
    return inv;
  });
}

async function cancel(structureId, id) {
  const inv = await Inventory.findOneAndUpdate({ _id: id, structureId, status: "DRAFT" }, { $set: { status: "CANCELLED" } }, { new: true });
  if (!inv) throw notFound();
  return inv;
}

async function list(structureId) {
  return { items: await Inventory.find({ structureId, status: { $ne: "CANCELLED" } }).sort({ createdAt: -1 }).limit(50).select("-lines") };
}

async function get(structureId, id) {
  const inv = await Inventory.findOne({ _id: id, structureId });
  if (!inv) throw notFound();
  return inv;
}

module.exports = { open, saveCounts, validate, cancel, list, get };
