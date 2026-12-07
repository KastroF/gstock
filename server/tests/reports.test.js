const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, createAdmin, activeMerchant } = require("./helpers");
const { milkProduct } = require("./fixtures");
const Expense = require("../src/models/Expense.model");

describe("Dépenses et tableau de bord", () => {
  let token, milk, box;
  const as = (req) => req.set("Authorization", `Bearer ${token}`);
  let n = 0;
  const key = () => `key-${++n}-${Date.now()}`;
  const expense = (body) => as(api().post("/api/v1/expenses").send({ idempotencyKey: key(), ...body }));
  const sell = (qty, payment = { method: "CASH" }) =>
    as(api().post("/api/v1/sales").send({ idempotencyKey: key(), lines: [{ productId: milk._id, packagingId: box, qty }], payment }));
  const from = () => new Date(Date.now() - 86400000).toISOString();
  const to = () => new Date(Date.now() + 86400000).toISOString();
  const dash = async () => (await as(api().get(`/api/v1/reports/dashboard?from=${from()}&to=${to()}`))).body;

  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await clearDb();
    token = await activeMerchant(await createAdmin());
    milk = await milkProduct(token);
    box = milk.packagings.find((p) => p.isBase)._id;
  });

  it("dépense : création idempotente, catégorie vérifiée, annulation", async () => {
    const k = "depense-001";
    const body = { idempotencyKey: k, categoryCode: "LOYER", amount: 50000, label: "Loyer décembre" };
    const [a, b] = await Promise.all([as(api().post("/api/v1/expenses").send(body)), as(api().post("/api/v1/expenses").send(body))]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(await Expense.countDocuments(), 1);
    const bad = await expense({ categoryCode: "INCONNUE", amount: 10 });
    assert.equal(bad.status, 400);
    const neg = await expense({ categoryCode: "LOYER", amount: -5 });
    assert.equal(neg.status, 400);
    const id = (a.body.expense || b.body.expense)._id;
    assert.equal((await as(api().post(`/api/v1/expenses/${id}/cancel`).send({ reason: "Doublon" }))).status, 200);
    assert.equal((await as(api().post(`/api/v1/expenses/${id}/cancel`).send({ reason: "Doublon" }))).body.error.code, "ALREADY_CANCELLED");
  });

  it("catégorie personnelle ajoutée par le commerçant", async () => {
    const opt = await as(api().post("/api/v1/catalog-options").send({ kind: "EXPENSE_CATEGORY", label: "Gardiennage" }));
    assert.equal(opt.status, 201, JSON.stringify(opt.body));
    assert.equal((await expense({ categoryCode: opt.body.code, amount: 15000 })).status, 201);
  });

  it("jeu de référence : CA, marge, dépenses, pertes, résultat — tout se recoupe", async () => {
    // Coût de la boîte : (24 000 + 3 000) / 24 = 1 125 F ; vendue 1 350 F.
    await sell(10); // 13 500 — coût 11 250
    await sell(4, { method: "CREDIT", customerName: "Rose" }); // 5 400 à crédit — coût 4 500
    const cancelled = (await sell(2)).body.sale;
    await as(api().post(`/api/v1/sales/${cancelled._id}/cancel`).send({ reason: "Erreur" }));
    await expense({ categoryCode: "LOYER", amount: 50000 });
    await expense({ categoryCode: "ELECTRICITE", amount: 12000 });
    const x = (await expense({ categoryCode: "AUTRE", amount: 999 })).body.expense;
    await as(api().post(`/api/v1/expenses/${x._id}/cancel`).send({ reason: "Erreur" }));
    // Inventaire : stock 34, compté 31 → 2 pertes, 1 vente estimée.
    const inv = (await as(api().post("/api/v1/inventories").send({}))).body.inventory;
    await as(api().put(`/api/v1/inventories/${inv._id}/counts`).send({ counts: [{ productId: milk._id, countedBase: 31 }] }));
    const v = await as(api().post(`/api/v1/inventories/${inv._id}/validate`).send({ lines: [{ productId: milk._id, breakdown: { LOSS: 2, ESTIMATED_SALE: 1 } }] }));
    assert.equal(v.status, 200, JSON.stringify(v.body));

    const d = await dash();
    const c = d.current;
    assert.equal(c.count, 2);
    assert.equal(c.revenue, 18900);
    assert.equal(c.estimatedRevenue, 1350);
    assert.equal(c.cogs, 16875); // 15 boîtes × 1 125
    assert.equal(c.grossMargin, 3375);
    assert.equal(c.expenses, 62000);
    assert.equal(c.losses, 2250);
    assert.equal(c.result, 3375 - 62000 - 2250);
    assert.equal(c.creditSales, 5400);
    assert.equal(d.receivables.total, 5400);
    assert.equal(d.stock.value, 31 * 1125);
    assert.deepEqual(d.expensesByCategory.map((e) => [e.categoryCode, e.amount]), [["LOYER", 50000], ["ELECTRICITE", 12000]]);
    assert.equal(d.topProducts[0].revenue, 20250);
    assert.equal(d.byPayment.CASH.amount, 13500);
    assert.equal(d.byPayment.CREDIT.amount, 5400);
    // La série jour par jour additionne exactement le total.
    assert.equal(d.series.reduce((a, s) => a + s.revenue, 0), c.revenue + c.estimatedRevenue);
    assert.equal(d.series.reduce((a, s) => a + s.expenses, 0), c.expenses);
    assert.equal(d.previous.revenue, 0);
    // Le résumé du jour dit la même chose.
    const sum = (await as(api().get(`/api/v1/sales/summary?from=${from()}&to=${to()}`))).body;
    assert.equal(sum.revenue, c.revenue);
    assert.equal(sum.grossMargin, c.grossMargin);
    assert.equal(sum.lossesValue, c.losses);
  });

  it("période invalide refusée", async () => {
    const r = await as(api().get(`/api/v1/reports/dashboard?from=${to()}&to=${from()}`));
    assert.equal(r.status, 400);
  });
});
