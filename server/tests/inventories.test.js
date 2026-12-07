const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, createAdmin, activeMerchant } = require("./helpers");
const { milkProduct } = require("./fixtures");
const StockMovement = require("../src/models/StockMovement.model");
const Sale = require("../src/models/Sale.model");

describe("Inventaire périodique", () => {
  let token, milk, beer;
  const as = (req) => req.set("Authorization", `Bearer ${token}`);
  const stockOf = async (id) => (await as(api().get(`/api/v1/products/${id}`))).body.product.stock;
  const openInv = async (body = {}) => (await as(api().post("/api/v1/inventories").send(body))).body.inventory;
  const count = (id, counts) => as(api().put(`/api/v1/inventories/${id}/counts`).send({ counts }));
  const validate = (id, lines) => as(api().post(`/api/v1/inventories/${id}/validate`).send({ lines }));

  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await clearDb();
    token = await activeMerchant(await createAdmin());
    milk = await milkProduct(token);
    beer = await milkProduct(token, { name: "Bière Régab", initialStock: { packagingKey: "base", qty: 10 } });
  });

  it("manque ventilé : ventes estimées (CA estimé), pertes, casse — stock = compté", async () => {
    const inv = await openInv();
    assert.equal(inv.lines.length, 2);
    await count(inv._id, [{ productId: milk._id, countedBase: 30 }]);
    const res = await validate(inv._id, [{ productId: milk._id, theoreticalBase: 48, breakdown: { ESTIMATED_SALE: 15, LOSS: 2, BREAKAGE: 1 } }]);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const v = res.body.inventory;
    assert.equal(v.status, "VALIDATED");
    assert.equal(v.totals.countedProducts, 1);
    assert.equal(v.totals.estimatedSalesValue, 20250);
    assert.equal(v.totals.lossesValue, 3375);
    assert.equal((await stockOf(milk._id)).qtyBase, 30);
    assert.equal((await stockOf(beer._id)).qtyBase, 10); // non compté : inchangé (R-54)

    const sale = await Sale.findById(v.saleId);
    assert.equal(sale.source, "INVENTORY_ESTIMATE");
    assert.equal(sale.total, 20250);
    const types = (await StockMovement.find({ refId: inv._id }).sort({ balanceAfter: -1 })).map((m) => [m.type, m.qtyBase, m.balanceAfter]);
    assert.deepEqual(types, [["ESTIMATED_SALE", -15, 33], ["LOSS", -2, 31], ["BREAKAGE", -1, 30]]);

    const from = new Date(Date.now() - 86400000).toISOString();
    const to = new Date(Date.now() + 86400000).toISOString();
    const sum = (await as(api().get(`/api/v1/sales/summary?from=${from}&to=${to}`))).body;
    assert.equal(sum.revenue, 0);
    assert.equal(sum.estimatedRevenue, 20250);
    assert.equal(sum.lossesValue, 3375);
  });

  it("jamais supposé en ventes : ventilation incomplète refusée", async () => {
    const inv = await openInv();
    await count(inv._id, [{ productId: milk._id, countedBase: 40 }]);
    const res = await validate(inv._id, [{ productId: milk._id, breakdown: { ESTIMATED_SALE: 5 } }]);
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "BREAKDOWN_MISMATCH");
    assert.equal(res.body.error.details.missing, 8);
    assert.equal((await stockOf(milk._id)).qtyBase, 48);
  });

  it("surplus : ajustement positif au coût moyen", async () => {
    const inv = await openInv();
    await count(inv._id, [{ productId: beer._id, countedBase: 12 }]);
    const res = await validate(inv._id, [{ productId: beer._id, note: "Casier oublié" }]);
    assert.equal(res.status, 200);
    assert.equal(res.body.inventory.totals.surplusValue, 2250);
    assert.equal((await stockOf(beer._id)).qtyBase, 12);
  });

  it("vente pendant le comptage : refus avec le nouveau stock (pas de devinette)", async () => {
    const inv = await openInv();
    await count(inv._id, [{ productId: milk._id, countedBase: 40 }]);
    const box = milk.packagings.find((p) => p.isBase)._id;
    await as(api().post("/api/v1/sales").send({ idempotencyKey: "pendant-inventaire", lines: [{ productId: milk._id, packagingId: box, qty: 3 }], payment: { method: "CASH" } }));
    const res = await validate(inv._id, [{ productId: milk._id, theoreticalBase: 48, breakdown: { ESTIMATED_SALE: 8 } }]);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "INVENTORY_STALE");
    assert.equal(res.body.error.details.products[0].theoreticalBase, 45);
    const ok = await validate(inv._id, [{ productId: milk._id, theoreticalBase: 45, breakdown: { ESTIMATED_SALE: 5 } }]);
    assert.equal(ok.status, 200);
    assert.equal((await stockOf(milk._id)).qtyBase, 40);
  });

  it("un seul brouillon à la fois ; partiel ; rien compté refusé ; validation unique", async () => {
    const a = await openInv({ scope: "PARTIAL", productIds: [beer._id] });
    const b = await as(api().post("/api/v1/inventories").send({}));
    assert.equal(b.status, 200);
    assert.equal(b.body.existing, true);
    assert.equal(b.body.inventory._id, a._id);
    assert.equal(a.lines.length, 1);
    assert.equal((await validate(a._id, [])).body.error.code, "NOTHING_COUNTED");
    await count(a._id, [{ productId: beer._id, countedBase: 10 }]);
    assert.equal((await validate(a._id, [])).status, 200);
    assert.equal((await validate(a._id, [])).status, 404);
  });

  it("une vente estimée ne s'annule pas seule", async () => {
    const inv = await openInv();
    await count(inv._id, [{ productId: milk._id, countedBase: 47 }]);
    const v = (await validate(inv._id, [{ productId: milk._id, breakdown: { ESTIMATED_SALE: 1 } }])).body.inventory;
    const c = await as(api().post(`/api/v1/sales/${v.saleId}/cancel`).send({ reason: "test" }));
    assert.equal(c.status, 409);
    assert.equal(c.body.error.code, "INVALID_TRANSITION");
  });

  it("réglage du mode de stock", async () => {
    const r = await as(api().patch("/api/v1/settings").send({ stockMode: "PERIODIC" }));
    assert.equal(r.body.structure.settings.stockMode, "PERIODIC");
  });
});
