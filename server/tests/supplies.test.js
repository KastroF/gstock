const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, createAdmin, activeMerchant } = require("./helpers");
const StockMovement = require("../src/models/StockMovement.model");
const Supply = require("../src/models/Supply.model");

const product = (name, over = {}) => ({
  name,
  natureCode: "POUDRE",
  presentationCode: "BOITE",
  baseUnit: { code: "BOITE", label: "Boîte" },
  packagings: [{ key: "carton", label: "Carton de 24", presentationCode: "CARTON", qtyInBase: 24 }],
  pricing: { method: "MARKUP_ON_COST", value: 20 },
  ...over,
});

describe("Approvisionnements", () => {
  let token, milk, sugar, milkCarton, sugarBase;
  const as = (req) => req.set("Authorization", `Bearer ${token}`);
  let n = 0;
  const key = () => `test-key-${++n}-${Date.now()}`;
  const supply = (body) => as(api().post("/api/v1/supplies").send({ idempotencyKey: key(), ...body }));
  const getP = async (id) => (await as(api().get(`/api/v1/products/${id}`))).body.product;

  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await clearDb();
    token = await activeMerchant(await createAdmin());
    milk = (await as(api().post("/api/v1/products").send(product("Lait Nido")))).body.product;
    sugar = (await as(api().post("/api/v1/products").send(product("Sucre", { packagings: [] })))).body.product;
    milkCarton = milk.packagings.find((p) => !p.isBase)._id;
    sugarBase = sugar.packagings[0]._id;
  });

  it("exemple du cahier des charges : 1 carton 24 000 F + 3 000 F → 1 125 F la boîte, 24 en stock", async () => {
    const res = await supply({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 24000 }], charges: [{ type: "TRANSPORT", amount: 3000 }] });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.match(res.body.supply.number, /^APP-\d{4}-0001$/);
    assert.equal(res.body.supply.lines[0].unitCostBase, 1125);
    const p = await getP(milk._id);
    assert.equal(p.stock.qtyBase, 24);
    assert.equal(p.stock.avgCostBase, 1125);
    assert.equal(p.stock.initialized, true);
    assert.equal(p.packagings.find((x) => x.isBase).suggested, 1350);
    assert.equal(p.packagings.find((x) => !x.isBase).locked, true);
  });

  it("frais répartis entre plusieurs produits, sans perte ni double comptage", async () => {
    const res = await supply({
      lines: [
        { productId: milk._id, packagingId: milkCarton, qty: 2, unitPrice: 24000 },
        { productId: sugar._id, packagingId: sugarBase, qty: 10, unitPrice: 700 },
      ],
      charges: [{ type: "TRANSPORT", amount: 2000 }, { type: "AUTRE", amount: 1001 }],
    });
    const s = res.body.supply;
    assert.equal(s.totals.goods, 55000);
    assert.equal(s.totals.charges, 3001);
    assert.equal(s.totals.grand, 58001);
    assert.equal(s.lines.reduce((a, l) => a + l.allocatedCharges, 0), 3001);
    assert.equal(s.lines.reduce((a, l) => a + l.lineTotal + l.allocatedCharges, 0), s.totals.grand);
  });

  it("coût moyen pondéré après plusieurs achats à des prix différents", async () => {
    await supply({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 24000 }] }); // 1 000 / boîte
    await supply({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 28800 }] }); // 1 200 / boîte
    const p = await getP(milk._id);
    assert.equal(p.stock.qtyBase, 48);
    assert.equal(p.stock.avgCostBase, 1100);
    const mv = await StockMovement.find({ productId: milk._id }).sort({ at: 1 });
    assert.deepEqual(mv.map((m) => m.balanceAfter), [24, 48]);
  });

  it("prix à revoir quand le coût monte (le prix n'est jamais changé seul)", async () => {
    await supply({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 24000 }] });
    const box = (await getP(milk._id)).packagings.find((x) => x.isBase);
    await as(api().put(`/api/v1/products/${milk._id}/prices`).send({ prices: [{ packagingId: box._id, salePrice: 1200 }] }));
    assert.equal((await getP(milk._id)).packagings.find((x) => x.isBase).priceToReview, false);
    await supply({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 3, unitPrice: 36000 }] }); // 1 500 / boîte
    const after = (await getP(milk._id)).packagings.find((x) => x.isBase);
    assert.equal(after.salePrice, 1200);
    assert.equal(after.priceToReview, true);
  });

  it("même clé envoyée deux fois (même en simultané) : un seul achat", async () => {
    const body = { idempotencyKey: "double-envoi-0001", lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 24000 }] };
    const [a, b] = await Promise.all([as(api().post("/api/v1/supplies").send(body)), as(api().post("/api/v1/supplies").send(body))]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.body.supply._id, b.body.supply._id);
    const again = await as(api().post("/api/v1/supplies").send(body));
    assert.equal(again.body.replayed, true);
    assert.equal(await Supply.countDocuments(), 1);
    assert.equal((await getP(milk._id)).stock.qtyBase, 24);
  });

  it("achats simultanés différents du même produit : aucun stock perdu, numéros distincts", async () => {
    const res = await Promise.all(
      Array.from({ length: 5 }, () => supply({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 24000 }] }))
    );
    assert.ok(res.every((r) => r.status === 201), JSON.stringify(res.map((r) => r.body)));
    assert.equal(new Set(res.map((r) => r.body.supply.number)).size, 5);
    const p = await getP(milk._id);
    assert.equal(p.stock.qtyBase, 120);
    const mv = await StockMovement.find({ productId: milk._id }).sort({ balanceAfter: 1 });
    assert.deepEqual(mv.map((m) => m.balanceAfter), [24, 48, 72, 96, 120]);
  });

  it("annulation : stock et coût moyen restaurés, mouvements correctifs, une seule fois", async () => {
    await supply({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 24000 }] });
    const s2 = (await supply({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 28800 }] })).body.supply;
    const c = await as(api().post(`/api/v1/supplies/${s2._id}/cancel`).send({ reason: "Erreur de saisie" }));
    assert.equal(c.status, 200);
    assert.equal(c.body.supply.status, "CANCELLED");
    const p = await getP(milk._id);
    assert.equal(p.stock.qtyBase, 24);
    assert.equal(p.stock.avgCostBase, 1000);
    const types = (await StockMovement.find({ productId: milk._id }).sort({ at: 1 })).map((m) => m.type);
    assert.deepEqual(types, ["SUPPLY", "SUPPLY", "SUPPLY_CANCEL"]);
    const again = await as(api().post(`/api/v1/supplies/${s2._id}/cancel`).send({ reason: "Encore" }));
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "ALREADY_CANCELLED");
  });

  it("annulation refusée si la marchandise n'est plus en stock (jamais de stock négatif)", async () => {
    const s = (await supply({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 24000 }] })).body.supply;
    const Product = require("../src/models/Product.model");
    await Product.updateOne({ _id: milk._id }, { $set: { "stock.qtyBase": 10 } }); // 14 boîtes « vendues »
    const c = await as(api().post(`/api/v1/supplies/${s._id}/cancel`).send({ reason: "Erreur" }));
    assert.equal(c.status, 409);
    assert.equal(c.body.error.code, "INSUFFICIENT_STOCK");
    assert.equal((await Supply.findById(s._id)).status, "POSTED");
    assert.equal((await getP(milk._id)).stock.qtyBase, 10);
  });

  it("calcul à blanc : coût par ligne et coût moyen projeté, rien d'enregistré", async () => {
    await supply({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 24000 }] });
    const res = await as(
      api().post("/api/v1/supplies/preview").send({ lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 28800 }], charges: [] })
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.lines[0].avgCostBefore, 1000);
    assert.equal(res.body.lines[0].avgCostAfter, 1100);
    assert.equal((await getP(milk._id)).stock.qtyBase, 24);
  });

  it("refuse un produit d'un autre commerce, une date future, une ligne vide", async () => {
    const other = await activeMerchant((await api().post("/api/v1/auth/login").send({ phone: "066000000", password: "adminpass" })).body.accessToken, { phone: "066 11 22 33" });
    const r1 = await api()
      .post("/api/v1/supplies")
      .set("Authorization", `Bearer ${other}`)
      .send({ idempotencyKey: key(), lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 1 }] });
    assert.equal(r1.status, 400);
    const future = new Date(Date.now() + 5 * 86400000).toISOString();
    assert.equal((await supply({ date: future, lines: [{ productId: milk._id, packagingId: milkCarton, qty: 1, unitPrice: 1 }] })).status, 400);
    assert.equal((await supply({ lines: [] })).status, 400);
    assert.equal((await getP(milk._id)).stock.qtyBase, 0);
  });
});
