const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, createAdmin, activeMerchant, validRegistration } = require("./helpers");
const StockMovement = require("../src/models/StockMovement.model");
const PriceHistory = require("../src/models/PriceHistory.model");

/** Lait en boîte : acheté en carton de 24, vendu à la boîte et au carton. */
const milk = (over = {}) => ({
  name: "Lait en boîte Nido",
  natureCode: "POUDRE",
  presentationCode: "BOITE",
  baseUnit: { code: "BOITE", label: "Boîte" },
  packagings: [{ key: "carton", label: "Carton de 24", presentationCode: "CARTON", qtyInBase: 24 }],
  purchase: { packagingKey: "carton", unitPrice: 24000, qty: 1, charges: [{ type: "TRANSPORT", amount: 2000 }, { type: "LIVRAISON", amount: 1000 }] },
  pricing: { method: "MARKUP_ON_COST", value: 20 },
  prices: [{ packagingKey: "base", salePrice: 1350 }],
  lowStockThreshold: 6,
  initialStock: { packagingKey: "carton", qty: 2 },
  ...over,
});

describe("Produits, conditionnements, prix et stock de départ", () => {
  let token;
  const as = (req, t = token) => req.set("Authorization", `Bearer ${t}`);

  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await clearDb();
    const admin = await createAdmin();
    token = await activeMerchant(admin);
  });

  it("crée un produit : coût, prix suggéré, stock en unités de base, mouvement initial", async () => {
    const res = await as(api().post("/api/v1/products").send(milk()));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const p = res.body.product;
    const box = p.packagings.find((x) => x.isBase);
    const carton = p.packagings.find((x) => !x.isBase);
    assert.equal(p.lastPurchase.unitCostBase, 1125);
    assert.equal(box.costPrice, 1125);
    assert.equal(box.suggested, 1350);
    assert.equal(box.salePrice, 1350);
    assert.equal(box.priceInfo.margin, 225);
    assert.equal(carton.costPrice, 27000);
    assert.equal(carton.suggested, 32400);
    assert.equal(p.stock.qtyBase, 48);
    assert.equal(p.stock.valueAtCost, 54000);
    assert.equal(carton.locked, true);

    const mv = await StockMovement.find({ productId: p._id });
    assert.equal(mv.length, 1);
    assert.equal(mv[0].type, "INITIAL");
    assert.equal(mv[0].qtyBase, 48);
    assert.equal(await PriceHistory.countDocuments({ productId: p._id }), 2);
  });

  it("le serveur ignore tout montant calculé envoyé par le téléphone", async () => {
    const res = await as(api().post("/api/v1/products").send(milk({ stock: { qtyBase: 9999, avgCostBase: 1 } })));
    assert.equal(res.status, 201);
    assert.equal(res.body.product.stock.qtyBase, 48);
    assert.equal(res.body.product.stock.avgCostBase, 1125);
  });

  it("refuse un nom en double (accents et casse ignorés)", async () => {
    await as(api().post("/api/v1/products").send(milk()));
    const res = await as(api().post("/api/v1/products").send(milk({ name: "LAIT EN BOITE nido" })));
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "DUPLICATE_NAME");
  });

  it("refuse un stock de départ sans prix d'achat", async () => {
    const res = await as(api().post("/api/v1/products").send(milk({ purchase: undefined })));
    assert.equal(res.status, 400);
    assert.equal(res.body.error.details.fields.purchase, "purchaseRequired");
  });

  it("valeurs libres : une présentation inconnue est refusée, puis acceptée une fois ajoutée", async () => {
    const bad = await as(api().post("/api/v1/products").send(milk({ presentationCode: "POT_EN_VERRE" })));
    assert.equal(bad.status, 400);
    const opt = await as(api().post("/api/v1/catalog-options").send({ kind: "PRESENTATION", label: "Pot en verre" }));
    assert.equal(opt.body.code, "POT_EN_VERRE");
    const ok = await as(api().post("/api/v1/products").send(milk({ presentationCode: "POT_EN_VERRE" })));
    assert.equal(ok.status, 201);
    const lists = await as(api().get("/api/v1/catalog-options"));
    assert.ok(lists.body.PRESENTATION.some((o) => o.code === "POT_EN_VERRE" && o.label === "Pot en verre"));
  });

  it("cloisonnement : un autre commerce ne voit ni ne modifie le produit", async () => {
    const p = (await as(api().post("/api/v1/products").send(milk()))).body.product;
    const admin2 = await api().post("/api/v1/auth/login").send({ phone: "066000000", password: "adminpass" });
    const other = await activeMerchant(admin2.body.accessToken, { phone: "066 11 22 33", business: { ...validRegistration().business, name: "Autre" } });
    assert.equal((await as(api().get(`/api/v1/products/${p._id}`), other)).status, 404);
    assert.equal((await as(api().get("/api/v1/products"), other)).body.items.length, 0);
    assert.equal((await as(api().patch(`/api/v1/products/${p._id}`).send({ version: p.version, name: "X" }), other)).status, 404);
  });

  it("verrou optimiste : une version périmée est refusée", async () => {
    const p = (await as(api().post("/api/v1/products").send(milk()))).body.product;
    const a = await as(api().patch(`/api/v1/products/${p._id}`).send({ version: p.version, name: "Lait Nido 400 g" }));
    assert.equal(a.status, 200);
    const b = await as(api().patch(`/api/v1/products/${p._id}`).send({ version: p.version, lowStockThreshold: 3 }));
    assert.equal(b.status, 409);
    assert.equal(b.body.error.code, "VERSION_CONFLICT");
  });

  it("le commerçant change son prix : historique avec le prix suggéré", async () => {
    const p = (await as(api().post("/api/v1/products").send(milk()))).body.product;
    const box = p.packagings.find((x) => x.isBase);
    const res = await as(api().put(`/api/v1/products/${p._id}/prices`).send({ prices: [{ packagingId: box._id, salePrice: 1000 }] }));
    assert.equal(res.status, 200);
    const nb = res.body.product.packagings.find((x) => x.isBase);
    assert.equal(nb.priceInfo.belowCost, true);
    const h = await PriceHistory.findOne({ packagingId: box._id, source: "MANUAL" });
    assert.equal(h.previousPrice, 1350);
    assert.equal(h.suggestedPrice, 1350);
  });

  it("un conditionnement utilisé ne change plus de contenance", async () => {
    const p = (await as(api().post("/api/v1/products").send(milk()))).body.product;
    const carton = p.packagings.find((x) => !x.isBase);
    const res = await as(api().patch(`/api/v1/products/${p._id}/packagings/${carton._id}`).send({ qtyInBase: 12 }));
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "PACKAGING_LOCKED");
    const label = await as(api().patch(`/api/v1/products/${p._id}/packagings/${carton._id}`).send({ label: "Carton Nido" }));
    assert.equal(label.status, 200);
  });

  it("stock de départ : une seule fois, même avec deux envois simultanés", async () => {
    const p = (await as(api().post("/api/v1/products").send(milk({ initialStock: undefined })))).body.product;
    assert.equal(p.stock.initialized, false);
    const carton = p.packagings.find((x) => !x.isBase);
    const send = () => as(api().post(`/api/v1/products/${p._id}/initial-stock`).send({ packagingId: carton._id, qty: 3 }));
    const [r1, r2] = await Promise.all([send(), send()]);
    assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);
    const final = (await as(api().get(`/api/v1/products/${p._id}`))).body.product;
    assert.equal(final.stock.qtyBase, 72);
    assert.equal(await StockMovement.countDocuments({ productId: p._id }), 1);
  });

  it("liste : recherche sans accents et filtre stock faible", async () => {
    await as(api().post("/api/v1/products").send(milk()));
    await as(api().post("/api/v1/products").send(milk({ name: "Sucre en poudre", initialStock: { packagingKey: "base", qty: 3 } })));
    assert.equal((await as(api().get("/api/v1/products?q=sucre"))).body.items.length, 1);
    assert.equal((await as(api().get("/api/v1/products?q=boite"))).body.items.length, 1);
    const low = (await as(api().get("/api/v1/products?lowStock=1"))).body.items;
    assert.deepEqual(low.map((p) => p.name), ["Sucre en poudre"]);
  });

  it("calcul à blanc pour l'écran Prix", async () => {
    const res = await as(
      api().post("/api/v1/products/preview-price").send({
        purchase: { unitPrice: 24000, qty: 1, qtyInBase: 24, charges: [3000] },
        pricing: { method: "MARKUP_ON_COST", value: 20 },
        qtyInBase: [1, 24],
      })
    );
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.suggestions.map((s) => s.price), [1350, 32400]);
  });

  it("un compte en attente n'accède pas aux produits", async () => {
    const pending = (await api().post("/api/v1/auth/register").send(validRegistration({ phone: "074 00 00 01" }))).body;
    const res = await as(api().get("/api/v1/products"), pending.accessToken);
    assert.equal(res.status, 403);
  });
});
