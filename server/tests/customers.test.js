const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, createAdmin, activeMerchant } = require("./helpers");
const { milkProduct } = require("./fixtures");

describe("Dettes clients", () => {
  let token, milk, box;
  const as = (req) => req.set("Authorization", `Bearer ${token}`);
  let n = 0;
  const key = () => `k-${++n}-${Date.now()}`;
  const creditSale = (qty, payment) =>
    as(api().post("/api/v1/sales").send({ idempotencyKey: key(), lines: [{ productId: milk._id, packagingId: box, qty }], payment: { method: "CREDIT", ...payment } }));
  const customer = async (id) => (await as(api().get(`/api/v1/customers/${id}`))).body;

  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await clearDb();
    token = await activeMerchant(await createAdmin());
    milk = await milkProduct(token);
    box = milk.packagings.find((p) => p.isBase)._id;
  });

  it("vente à crédit avec acompte : la dette = reste dû, journal tenu", async () => {
    const c = (await as(api().post("/api/v1/customers").send({ name: "Maman Rose", phone: "077 00 00 00" }))).body.customer;
    const s = (await creditSale(4, { customerId: c._id, paidNow: 1400 })).body.sale;
    assert.equal(s.total, 5400);
    assert.equal(s.payment.credited, 4000);
    const d = await customer(c._id);
    assert.equal(d.customer.balance, 4000);
    assert.equal(d.entries[0].type, "CREDIT_SALE");
    assert.equal(d.entries[0].saleNumber, s.number);
  });

  it("client créé à la volée par son nom (vente hors connexion), retrouvé sans doublon", async () => {
    await creditSale(1, { customerName: "Papa Jean" });
    await creditSale(2, { customerName: "papa  JEAN" });
    const list = (await as(api().get("/api/v1/customers?withDebt=1"))).body;
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].balance, 4050);
    assert.equal(list.receivables.total, 4050);
    assert.equal(list.receivables.debtors, 1);
  });

  it("remboursements : partiels, jamais plus que la dette, une clé = un paiement", async () => {
    await creditSale(4, { customerName: "Awa" });
    const c = (await as(api().get("/api/v1/customers"))).body.items[0];
    const body = { amount: 2000, method: "MOBILE_MONEY", idempotencyKey: "remb-0000001" };
    const [a, b] = await Promise.all([as(api().post(`/api/v1/customers/${c._id}/payments`).send(body)), as(api().post(`/api/v1/customers/${c._id}/payments`).send(body))]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal((await customer(c._id)).customer.balance, 3400);
    const over = await as(api().post(`/api/v1/customers/${c._id}/payments`).send({ amount: 5000, method: "CASH", idempotencyKey: "remb-0000002" }));
    assert.equal(over.status, 409);
    assert.equal(over.body.error.code, "OVERPAYMENT");
    await as(api().post(`/api/v1/customers/${c._id}/payments`).send({ amount: 3400, method: "CASH", idempotencyKey: "remb-0000003" }));
    assert.equal((await customer(c._id)).customer.balance, 0);
  });

  it("vente à crédit annulée : la dette est retirée", async () => {
    const s = (await creditSale(2, { customerName: "Koffi" })).body.sale;
    await as(api().post(`/api/v1/sales/${s._id}/cancel`).send({ reason: "Erreur" }));
    const c = (await as(api().get("/api/v1/customers"))).body.items[0];
    const d = await customer(c._id);
    assert.equal(d.customer.balance, 0);
    assert.deepEqual(d.entries.map((e) => e.type), ["SALE_CANCEL", "CREDIT_SALE"]);
  });

  it("crédit sans client refusé ; résumé : ventes à crédit et total à recevoir", async () => {
    const r = await creditSale(1, {});
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, "CUSTOMER_REQUIRED");
    await creditSale(2, { customerName: "Ali", paidNow: 700 });
    const from = new Date(Date.now() - 86400000).toISOString();
    const to = new Date(Date.now() + 86400000).toISOString();
    const sum = (await as(api().get(`/api/v1/sales/summary?from=${from}&to=${to}`))).body;
    assert.equal(sum.creditSales, 2000);
    assert.equal(sum.receivables, 2000);
  });
});
