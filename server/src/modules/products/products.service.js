const mongoose = require("mongoose");
const Product = require("../../models/Product.model");
const Category = require("../../models/Category.model");
const StockMovement = require("../../models/StockMovement.model");
const PriceHistory = require("../../models/PriceHistory.model");
const AuditLog = require("../../models/AuditLog.model");
const catalog = require("../catalog/catalog.service");
const { withTransaction } = require("../../lib/transaction");
const { nameKey, escapeRegex } = require("../../lib/http");
const { AppError, ERROR_CODES, notFound } = require("../../lib/errors");
const { computeCost, suggestPrice, describePrice, PricingError } = require("@gstock/shared");

const oid = () => new mongoose.Types.ObjectId();

const duplicateName = () => new AppError(409, ERROR_CODES.DUPLICATE_NAME, { fields: { name: "DUPLICATE_NAME" } });
const conflict = (current) => new AppError(409, ERROR_CODES.VERSION_CONFLICT, { version: current });

/** Traduit une erreur du moteur de prix en erreur HTTP 400. */
function pricing(fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof PricingError) throw new AppError(400, e.code, { fields: { [e.field]: e.code } });
    throw e;
  }
}

/**
 * Vue d'un produit pour les apps : pour chaque conditionnement vendable, son
 * coût de revient, le prix suggéré par la règle du commerçant, et ce que
 * rapporte le prix qu'il a choisi. Tout est calculé ici, jamais sur le téléphone.
 */
function toDTO(p) {
  const o = p.toObject ? p.toObject({ versionKey: false }) : p;
  const cost = o.stock.avgCostBase || o.lastPurchase?.unitCostBase || 0;
  const hasCost = cost > 0;
  o.packagings = o.packagings.map((pk) => {
    const out = { ...pk, costPrice: hasCost ? Math.round(cost * pk.qtyInBase * 100) / 100 : null };
    if (hasCost && o.pricing?.method) {
      out.suggested = suggestPrice({ unitCostBase: cost, qtyInBase: pk.qtyInBase, method: o.pricing.method, value: o.pricing.value }).price;
    }
    if (hasCost && pk.salePrice != null) out.priceInfo = describePrice(cost * pk.qtyInBase, pk.salePrice);
    // R-25 : le coût a monté et le prix choisi ne donne plus la marge visée → « prix à revoir ».
    // Rien n'est modifié automatiquement : le commerçant décide.
    out.priceToReview = out.suggested != null && pk.salePrice != null && pk.salePrice < out.suggested;
    return out;
  });
  o.stock.lowStock = o.stock.initialized && o.stock.qtyBase <= o.stock.lowStockThreshold;
  o.stock.valueAtCost = Math.round(o.stock.qtyBase * (o.stock.avgCostBase || 0));
  return o;
}

async function assertCategory(structureId, categoryId, session) {
  if (!categoryId) return;
  const ok = await Category.exists({ _id: categoryId, structureId, active: true }).session(session || null);
  if (!ok) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { categoryId: "unknownOption" } });
}

async function create(structureId, userId, body) {
  await catalog.assertOption(structureId, "NATURE", body.natureCode, "natureCode");
  await catalog.assertOption(structureId, "PRESENTATION", body.presentationCode, "presentationCode");
  await catalog.assertOption(structureId, "UNIT", body.baseUnit.code, "baseUnit.code");
  for (const [i, pk] of body.packagings.entries()) {
    await catalog.assertOption(structureId, "PRESENTATION", pk.presentationCode, `packagings.${i}.presentationCode`);
  }
  await assertCategory(structureId, body.categoryId);

  // Le conditionnement « unité de base » existe toujours (qtyInBase = 1).
  const byKey = new Map();
  const base = { _id: oid(), label: body.baseUnit.label, presentationCode: body.presentationCode, qtyInBase: 1, isBase: true };
  byKey.set("base", base);
  for (const pk of body.packagings) {
    if (pk.qtyInBase === 1) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { packagings: "sameAsBase" } });
    byKey.set(pk.key, { _id: oid(), label: pk.label, presentationCode: pk.presentationCode, qtyInBase: pk.qtyInBase, purchasable: pk.purchasable, sellable: pk.sellable });
  }
  for (const pr of body.prices) byKey.get(pr.packagingKey).salePrice = pr.salePrice;

  let lastPurchase;
  if (body.purchase) {
    const pk = byKey.get(body.purchase.packagingKey);
    const c = pricing(() =>
      computeCost({ unitPrice: body.purchase.unitPrice, qty: body.purchase.qty, qtyInBase: pk.qtyInBase, charges: body.purchase.charges.map((x) => x.amount) })
    );
    lastPurchase = { packagingId: pk._id, unitPrice: body.purchase.unitPrice, qty: body.purchase.qty, charges: body.purchase.charges, unitCostBase: c.unitCostBase, at: new Date() };
  }

  const init = body.initialStock;
  const initQty = init ? init.qty * byKey.get(init.packagingKey).qtyInBase : 0;
  if (init && initQty > 0) {
    byKey.get(init.packagingKey).locked = true;
    base.locked = true;
  }

  try {
    return await withTransaction(async (session) => {
      const [product] = await Product.create(
        [
          {
            structureId,
            name: body.name,
            nameKey: nameKey(body.name),
            categoryId: body.categoryId,
            description: body.description,
            natureCode: body.natureCode,
            presentationCode: body.presentationCode,
            baseUnit: body.baseUnit,
            packagings: [...byKey.values()],
            stock: {
              qtyBase: initQty,
              avgCostBase: lastPurchase?.unitCostBase || 0,
              lowStockThreshold: body.lowStockThreshold,
              initialized: !!init,
            },
            lastPurchase,
            pricing: body.pricing,
          },
        ],
        { session }
      );

      if (init) {
        await StockMovement.create(
          [
            {
              structureId,
              productId: product._id,
              type: "INITIAL",
              qtyBase: initQty,
              packagingId: byKey.get(init.packagingKey)._id,
              packagingQty: init.qty,
              unitCostBase: lastPurchase?.unitCostBase || 0,
              balanceAfter: initQty,
              by: userId,
            },
          ],
          { session }
        );
      }

      const history = [];
      if (lastPurchase) {
        history.push({ structureId, productId: product._id, packagingId: lastPurchase.packagingId, kind: "PURCHASE", price: lastPurchase.unitPrice, unitCostBase: lastPurchase.unitCostBase, source: "PRODUCT_CREATE", by: userId });
      }
      const dto = toDTO(product);
      for (const pk of dto.packagings.filter((x) => x.salePrice != null)) {
        history.push({ structureId, productId: product._id, packagingId: pk._id, kind: "SALE", price: pk.salePrice, unitCostBase: lastPurchase?.unitCostBase, suggestedPrice: pk.suggested, source: "PRODUCT_CREATE", by: userId });
      }
      if (history.length) await PriceHistory.insertMany(history, { session });

      await AuditLog.create([{ structureId, actorId: userId, action: "PRODUCT_CREATE", entity: "Product", entityId: product._id }], { session });
      return dto;
    });
  } catch (e) {
    if (e.code === 11000) throw duplicateName();
    throw e;
  }
}

async function list(structureId, { q, categoryId, lowStock, active = true } = {}) {
  const filter = { structureId, active };
  if (categoryId) filter.categoryId = categoryId;
  if (q) filter.nameKey = { $regex: escapeRegex(nameKey(q)) };
  let items = (await Product.find(filter).sort({ name: 1 }).limit(500)).map(toDTO);
  if (lowStock) items = items.filter((p) => p.stock.lowStock);
  return { items };
}

async function get(structureId, id) {
  const p = await Product.findOne({ _id: id, structureId });
  if (!p) throw notFound();
  return toDTO(p);
}

/**
 * Met à jour avec la version lue par le client (verrou optimiste) : si un autre
 * appareil a modifié le produit entre-temps, on refuse plutôt que d'écraser.
 */
async function guardedUpdate(structureId, id, version, update, options = {}) {
  const p = await Product.findOneAndUpdate({ _id: id, structureId, version }, { ...update, $inc: { version: 1 } }, { new: true, ...options });
  if (p) return p;
  const current = await Product.findOne({ _id: id, structureId }).select("version").session(options.session || null);
  if (!current) throw notFound();
  throw conflict(current.version);
}

async function update(structureId, userId, id, body) {
  const { version, ...set } = body;
  if (set.natureCode) await catalog.assertOption(structureId, "NATURE", set.natureCode, "natureCode");
  if (set.presentationCode) await catalog.assertOption(structureId, "PRESENTATION", set.presentationCode, "presentationCode");
  if (set.categoryId) await assertCategory(structureId, set.categoryId);
  if (set.name) set.nameKey = nameKey(set.name);
  const unset = {};
  if (set.categoryId === null) {
    delete set.categoryId;
    unset.categoryId = 1;
  }
  if (set.lowStockThreshold != null) {
    set["stock.lowStockThreshold"] = set.lowStockThreshold;
    delete set.lowStockThreshold;
  }
  try {
    const p = await guardedUpdate(structureId, id, version, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
    await AuditLog.create({ structureId, actorId: userId, action: "PRODUCT_UPDATE", entity: "Product", entityId: p._id, data: Object.keys(body) });
    return toDTO(p);
  } catch (e) {
    if (e.code === 11000) throw duplicateName();
    throw e;
  }
}

/** Le commerçant fixe ses prix de vente (il garde toujours le dernier mot). */
async function setPrices(structureId, userId, id, prices) {
  return withTransaction(async (session) => {
    const p = await Product.findOne({ _id: id, structureId }).session(session);
    if (!p) throw notFound();
    const before = toDTO(p);
    const history = [];
    for (const { packagingId, salePrice } of prices) {
      const pk = p.packagings.id(packagingId);
      if (!pk || !pk.active) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { packagingId: "unknownPackaging" } });
      if (pk.salePrice === salePrice) continue;
      const prev = before.packagings.find((x) => String(x._id) === packagingId);
      history.push({ structureId, productId: p._id, packagingId: pk._id, kind: "SALE", price: salePrice, previousPrice: pk.salePrice, unitCostBase: p.stock.avgCostBase || p.lastPurchase?.unitCostBase, suggestedPrice: prev.suggested, source: "MANUAL", by: userId });
      pk.salePrice = salePrice;
    }
    if (!history.length) return before;
    p.version += 1;
    await p.save({ session });
    await PriceHistory.insertMany(history, { session });
    return toDTO(p);
  });
}

async function addPackaging(structureId, userId, id, body) {
  await catalog.assertOption(structureId, "PRESENTATION", body.presentationCode, "presentationCode");
  const p = await Product.findOne({ _id: id, structureId });
  if (!p) throw notFound();
  if (body.qtyInBase === 1) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { qtyInBase: "sameAsBase" } });
  if (p.packagings.length >= 20) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { packagings: "tooMany" } });
  const updated = await guardedUpdate(structureId, id, p.version, { $push: { packagings: { _id: oid(), ...body } } });
  return toDTO(updated);
}

async function updatePackaging(structureId, userId, id, packagingId, body) {
  const p = await Product.findOne({ _id: id, structureId });
  if (!p) throw notFound();
  const pk = p.packagings.id(packagingId);
  if (!pk) throw notFound();
  if (body.qtyInBase != null && body.qtyInBase !== pk.qtyInBase) {
    // Changer la contenance d'un carton déjà utilisé fausserait tout l'historique.
    if (pk.locked || pk.isBase) throw new AppError(409, ERROR_CODES.PACKAGING_LOCKED);
    if (body.qtyInBase === 1) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { qtyInBase: "sameAsBase" } });
  }
  if (pk.isBase && body.active === false) throw new AppError(409, ERROR_CODES.PACKAGING_LOCKED);
  const set = {};
  for (const [k, v] of Object.entries(body)) set[`packagings.$[pk].${k}`] = v;
  const updated = await guardedUpdate(structureId, id, p.version, { $set: set }, { arrayFilters: [{ "pk._id": pk._id }] });
  return toDTO(updated);
}

/** Nouveau prix d'achat de référence (sans entrée en stock : ce sera l'approvisionnement). */
async function setPurchaseReference(structureId, userId, id, body) {
  const p = await Product.findOne({ _id: id, structureId });
  if (!p) throw notFound();
  const pk = p.packagings.id(body.packagingId);
  if (!pk || !pk.active) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { packagingId: "unknownPackaging" } });
  const c = pricing(() => computeCost({ unitPrice: body.unitPrice, qty: body.qty, qtyInBase: pk.qtyInBase, charges: body.charges.map((x) => x.amount) }));
  const lastPurchase = { packagingId: pk._id, unitPrice: body.unitPrice, qty: body.qty, charges: body.charges, unitCostBase: c.unitCostBase, at: new Date() };
  return withTransaction(async (session) => {
    const set = { lastPurchase };
    // Sans stock, le coût moyen n'a pas d'historique : le nouveau coût s'impose.
    if (!(p.stock.qtyBase > 0)) set["stock.avgCostBase"] = c.unitCostBase;
    const updated = await guardedUpdate(structureId, id, p.version, { $set: set }, { session });
    await PriceHistory.create([{ structureId, productId: p._id, packagingId: pk._id, kind: "PURCHASE", price: body.unitPrice, previousPrice: p.lastPurchase?.unitPrice, unitCostBase: c.unitCostBase, source: "MANUAL", by: userId }], { session });
    return toDTO(updated);
  });
}

/** Stock de départ : une seule fois par produit (ensuite, approvisionnements et inventaires). */
async function initStock(structureId, userId, id, { packagingId, qty }) {
  return withTransaction(async (session) => {
    const p = await Product.findOne({ _id: id, structureId }).session(session);
    if (!p) throw notFound();
    if (p.stock.initialized) throw new AppError(409, ERROR_CODES.STOCK_ALREADY_INITIALIZED);
    const pk = p.packagings.id(packagingId);
    if (!pk || !pk.active) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { packagingId: "unknownPackaging" } });
    const cost = p.stock.avgCostBase || p.lastPurchase?.unitCostBase || 0;
    if (qty > 0 && !cost) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { purchase: "purchaseRequired" } });
    const qtyBase = qty * pk.qtyInBase;
    // Le filtre `stock.initialized: false` rend l'opération sûre même si deux
    // appareils envoient le stock de départ en même temps.
    const updated = await Product.findOneAndUpdate(
      { _id: p._id, structureId, "stock.initialized": false },
      {
        $set: { "stock.initialized": true, "stock.qtyBase": qtyBase, "stock.avgCostBase": cost, ...(qty > 0 ? { "packagings.$[lk].locked": true } : {}) },
        $inc: { version: 1 },
      },
      { new: true, session, ...(qty > 0 ? { arrayFilters: [{ $or: [{ "lk._id": pk._id }, { "lk.isBase": true }] }] } : {}) }
    );
    if (!updated) throw new AppError(409, ERROR_CODES.STOCK_ALREADY_INITIALIZED);
    await StockMovement.create([{ structureId, productId: p._id, type: "INITIAL", qtyBase, packagingId: pk._id, packagingQty: qty, unitCostBase: cost, balanceAfter: qtyBase, by: userId }], { session });
    return toDTO(updated);
  });
}

async function archive(structureId, userId, id, active) {
  const p = await Product.findOneAndUpdate({ _id: id, structureId }, { $set: { active }, $inc: { version: 1 } }, { new: true });
  if (!p) throw notFound();
  await AuditLog.create({ structureId, actorId: userId, action: active ? "PRODUCT_RESTORE" : "PRODUCT_ARCHIVE", entity: "Product", entityId: p._id });
  return toDTO(p);
}

async function movements(structureId, id) {
  const items = await StockMovement.find({ structureId, productId: id }).sort({ at: -1 }).limit(200);
  return { items };
}

async function priceHistory(structureId, id) {
  const items = await PriceHistory.find({ structureId, productId: id }).sort({ at: -1 }).limit(200);
  return { items };
}

/** Calcul à blanc, pour l'écran « Prix » : rien n'est enregistré. */
function preview(body) {
  return pricing(() => {
    let cost = null;
    let unitCostBase = body.unitCostBase;
    if (body.purchase) {
      cost = computeCost(body.purchase);
      unitCostBase = cost.unitCostBase;
    }
    if (unitCostBase == null) throw new PricingError("INVALID_AMOUNT", "unitCostBase");
    const suggestions = body.qtyInBase.map((q) => ({ qtyInBase: q, ...suggestPrice({ unitCostBase, qtyInBase: q, method: body.pricing.method, value: body.pricing.value }) }));
    return { cost, unitCostBase, suggestions };
  });
}

module.exports = { create, list, get, update, setPrices, addPackaging, updatePackaging, setPurchaseReference, initStock, archive, movements, priceHistory, preview, toDTO };
