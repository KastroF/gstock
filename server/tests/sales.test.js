const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, createAdmin, activeMerchant } = require("./helpers");
const StockMovement = require("../src/models/StockMovement.model");
const StockGap = require("../src/models/StockGap.model");
const Sale = require("../src/models/Sale.model");

describe("Ventes", () => {
  let token, milk, box, carton;
  const as = (req) => req.set("Authorization", `Bearer ${token}`);
  let n = 0;
  const key = () => `sale-key-${++n}-${Date.now()}`;
  const sell = (lines, extra = {}) => as(api().post("/api/v1/sales").send({ idempotencyKey: key(), lines, payment: { method: "CASH" }, ...extra }));
  const stock = async () => (await as(api().get(`/api/v1/products/${milk._id}`))).body.product.stock;

  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await clearDb();
    token = await activeMerchant(await createAdmin());
    // 2 cartons de 24 à 24 000 F + 3 000 F de frais → 1 125 F/boîte, 48 en stock.
    milk = (
      await as(
        api().post("/api/v1/products").send({
          name: "Lait Nido",
          natureCode: "POUDRE",
          presentationCode: "BOITE",
          baseUnit: { code: "BOITE", label: "Boîte" },
          packagings: [{ key: "carton", label: "Carton de 24", presentationCode: "CARTON", qtyInBase: 24, sellable: true }],
          purchase: { packagingKey: "carton", unitPrice: 24000, qty: 1, charges: [{ type: "TRANSPORT", amount: 3000 }] },
          prices: [{ packagingKey: "base", salePrice: 1350 }, { packagingKey: "carton", salePrice: 30000 }],
          initialStock: { packagingKey: "carton", qty: 2 },
        })
      )
    ).body.product;
    box = milk.packagings.find((p) => p.isBase)._id;
    carton = milk.packagings.find((p) => !p.isBase)._id;
  });

  it("vente au prix catalogue : total, coût figé, marge, monnaie, stock", async () => {
    const res = await sell([{ productId: milk._id, packagingId: box, qty: 3 }], { payment: { method: "CASH", received: 5000 } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const s = res.body.sale;
    assert.match(s.number, /^V-\d{4}-000001$/);
    assert.equal(s.total, 4050);
    assert.equal(s.cogs, 3375);
    assert.equal(s.grossMargin, 675);
    assert.equal(s.payment.change, 950);
    assert.equal((await stock()).qtyBase, 45);
  });

  it("vente au carton et prix négocié", async () => {
    const res = await sell([{ productId: milk._id, packagingId: carton, qty: 1, unitPrice: 29000 }]);
    assert.equal(res.body.sale.total, 29000);
    assert.equal(res.body.sale.lines[0].catalogPrice, 30000);
    assert.equal(res.body.sale.cogs, 27000);
    assert.equal((await stock()).qtyBase, 24);
  });

  it("en ligne : stock insuffisant → vente refusée en entier, rien ne bouge", async () => {
    const res = await sell([
      { productId: milk._id, packagingId: box, qty: 1 },
      { productId: milk._id, packagingId: carton, qty: 2 },
    ]);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "INSUFFICIENT_STOCK");
    assert.equal(res.body.error.details.productName, "Lait Nido");
    assert.equal((await stock()).qtyBase, 48);
    assert.equal(await Sale.countDocuments(), 0);
  });

  it("ventes simultanées du dernier stock : jamais négatif", async () => {
    const res = await Promise.all(Array.from({ length: 6 }, () => sell([{ productId: milk._id, packagingId: box, qty: 10 }])));
    const ok = res.filter((r) => r.status === 201).length;
    assert.equal(ok, 4);
    assert.ok(res.filter((r) => r.status !== 201).every((r) => r.body.error.code === "INSUFFICIENT_STOCK"));
    assert.equal((await stock()).qtyBase, 8);
  });

  it("hors connexion : vente gardée, stock à 0, écart à régulariser", async () => {
    const res = await sell([{ productId: milk._id, packagingId: box, qty: 50 }], { offline: true, date: new Date(Date.now() - 3600000).toISOString() });
    assert.equal(res.status, 201);
    assert.equal(res.body.sale.offline, true);
    assert.equal(res.body.sale.lines[0].shortageBase, 2);
    assert.equal(res.body.sale.total, 67500);
    assert.equal((await stock()).qtyBase, 0);
    const gaps = (await as(api().get("/api/v1/stock-gaps"))).body.items;
    assert.equal(gaps.length, 1);
    assert.equal(gaps[0].missingBase, 2);
    const r = await as(api().post(`/api/v1/stock-gaps/${gaps[0]._id}/resolve`).send({ resolution: "SUPPLY_FORGOTTEN" }));
    assert.equal(r.status, 200);
    assert.equal((await as(api().get("/api/v1/stock-gaps"))).body.items.length, 0);
  });

  it("double envoi depuis la file hors connexion : une seule vente", async () => {
    const body = { idempotencyKey: "outbox-sale-0001", lines: [{ productId: milk._id, packagingId: box, qty: 2 }], payment: { method: "MOBILE_MONEY" }, offline: true };
    const [a, b] = await Promise.all([as(api().post("/api/v1/sales").send(body)), as(api().post("/api/v1/sales").send(body))]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(await Sale.countDocuments(), 1);
    assert.equal((await stock()).qtyBase, 46);
  });

  it("annulation : stock rendu au coût d'origine, vente barrée, écarts annulés", async () => {
    const s = (await sell([{ productId: milk._id, packagingId: box, qty: 50 }], { offline: true })).body.sale;
    const c = await as(api().post(`/api/v1/sales/${s._id}/cancel`).send({ reason: "Client a rendu" }));
    assert.equal(c.status, 200);
    assert.equal(c.body.sale.status, "CANCELLED");
    const st = await stock();
    assert.equal(st.qtyBase, 48); // seules les 48 réellement sorties reviennent
    assert.equal(st.avgCostBase, 1125);
    assert.equal(await StockGap.countDocuments({ status: "OPEN" }), 0);
    const types = (await StockMovement.find({ productId: milk._id }).sort({ at: 1 })).map((m) => m.type);
    assert.deepEqual(types, ["INITIAL", "SALE", "SALE_CANCEL"]);
    assert.equal((await as(api().post(`/api/v1/sales/${s._id}/cancel`).send({ reason: "encore" }))).status, 409);
  });

  it("résumé du jour : CA, coût, marge brute, ventes annulées exclues", async () => {
    await sell([{ productId: milk._id, packagingId: box, qty: 2 }]);
    await sell([{ productId: milk._id, packagingId: box, qty: 1 }], { payment: { method: "MOBILE_MONEY" } });
    const x = (await sell([{ productId: milk._id, packagingId: box, qty: 5 }])).body.sale;
    await as(api().post(`/api/v1/sales/${x._id}/cancel`).send({ reason: "Erreur" }));
    const from = new Date(Date.now() - 86400000).toISOString();
    const to = new Date(Date.now() + 86400000).toISOString();
    const r = (await as(api().get(`/api/v1/sales/summary?from=${from}&to=${to}`))).body;
    assert.equal(r.count, 2);
    assert.equal(r.revenue, 4050);
    assert.equal(r.cogs, 3375);
    assert.equal(r.grossMargin, 675);
    assert.equal(r.byPayment.MOBILE_MONEY.amount, 1350);
    assert.equal(r.top[0].name, "Lait Nido");
  });

  it("refus : prix non fixé, remise supérieure au total, monnaie insuffisante", async () => {
    const Product = require("../src/models/Product.model");
    await Product.updateOne({ _id: milk._id }, { $unset: { "packagings.0.salePrice": 1 } });
    assert.equal((await sell([{ productId: milk._id, packagingId: box, qty: 1 }])).body.error.code, "PRICE_REQUIRED");
    assert.equal((await sell([{ productId: milk._id, packagingId: carton, qty: 1 }], { discount: 40000 })).body.error.code, "INVALID_DISCOUNT");
    assert.equal((await sell([{ productId: milk._id, packagingId: carton, qty: 1 }], { payment: { method: "CASH", received: 100 } })).status, 400);
    assert.equal((await stock()).qtyBase, 48);
  });
});
