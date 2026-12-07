const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, createAdmin, activeMerchant } = require("./helpers");
const { milkProduct } = require("./fixtures");
const StockMovement = require("../src/models/StockMovement.model");
const StockGap = require("../src/models/StockGap.model");

describe("Notes de table (bar)", () => {
  let token, beer, bottle;
  const as = (r) => r.set("Authorization", `Bearer ${token}`);
  const stock = async () => (await as(api().get(`/api/v1/products/${beer._id}`))).body.product.stock.qtyBase;
  const open = (clientId, tableLabel = "Table 1") => as(api().post("/api/v1/tabs").send({ clientId, tableLabel }));
  const add = (tab, lineId, qty = 1, extra = {}) => as(api().post(`/api/v1/tabs/${tab}/lines`).send({ lineId, productId: beer._id, packagingId: bottle, qty, ...extra }));
  const pay = (tab, payment, key = `pay-${tab}`) => as(api().post(`/api/v1/tabs/${tab}/pay`).send({ idempotencyKey: key, payment }));

  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await clearDb();
    token = await activeMerchant(await createAdmin(), { business: { name: "Bar Le Palmier", businessType: "BAR", district: "Louis", city: "Libreville", description: "Bar" } });
    // Régab : casier de 24, stock 10 bouteilles, vendue 1 350 F la bouteille.
    beer = await milkProduct(token, { name: "Régab", initialStock: { packagingKey: "base", qty: 10 } });
    bottle = beer.packagings.find((p) => p.isBase)._id;
  });

  it("le service : chaque ajout sort du stock, un retrait y revient, le paiement crée la vente", async () => {
    assert.equal((await open("tab-table-1-a")).status, 201);
    assert.equal((await add("tab-table-1-a", "line-0000001", 2)).status, 201);
    assert.equal(await stock(), 8);
    const r = await add("tab-table-1-a", "line-0000002", 1);
    assert.equal(r.body.tab.total, 4050);
    assert.equal(await stock(), 7);
    // Erreur de saisie : retirée, la bouteille revient.
    const rm = await as(api().post("/api/v1/tabs/tab-table-1-a/lines/line-0000002/remove").send({}));
    assert.equal(rm.body.tab.total, 2700);
    assert.equal(await stock(), 8);
    const list = (await as(api().get("/api/v1/tabs"))).body.items;
    assert.equal(list.length, 1);
    assert.equal(list[0].tableLabel, "Table 1");

    const p = await pay("tab-table-1-a", { method: "CASH", received: 5000 });
    assert.equal(p.status, 201, JSON.stringify(p.body));
    assert.equal(p.body.sale.total, 2700);
    assert.equal(p.body.sale.payment.change, 2300);
    assert.equal(p.body.sale.tableLabel, "Table 1");
    assert.equal(p.body.sale.lines.length, 1);
    assert.equal(await stock(), 8); // pas de deuxième sortie au paiement
    assert.equal((await as(api().get("/api/v1/tabs"))).body.items.length, 0);
    // Les mouvements « SALE » pointent vers la vente.
    assert.equal(await StockMovement.countDocuments({ refType: "Sale", refId: p.body.sale._id, type: "SALE" }), 2);
    // Note fermée : plus d'ajout.
    assert.equal((await add("tab-table-1-a", "line-0000003")).body.error.code, "TAB_CLOSED");
    // L'annulation de la vente remet en stock comme une vente normale.
    await as(api().post(`/api/v1/sales/${p.body.sale._id}/cancel`).send({ reason: "Erreur" }));
    assert.equal(await stock(), 10);
  });

  it("renvois (hors connexion) : chaque opération ne compte qu'une fois", async () => {
    await open("tab-replay-0001");
    assert.equal((await open("tab-replay-0001")).status, 200);
    await add("tab-replay-0001", "line-replay-01", 3);
    const again = await add("tab-replay-0001", "line-replay-01", 3);
    assert.equal(again.status, 200);
    assert.equal(await stock(), 7);
    const [a, b] = await Promise.all([pay("tab-replay-0001", { method: "MOBILE_MONEY" }), pay("tab-replay-0001", { method: "MOBILE_MONEY" })]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    const sum = (await as(api().get(`/api/v1/sales/summary?from=${new Date(Date.now() - 86400000).toISOString()}&to=${new Date(Date.now() + 86400000).toISOString()}`))).body;
    assert.equal(sum.count, 1);
    assert.equal(sum.revenue, 4050);
  });

  it("en ligne : pas de stock négatif ; hors connexion : écart à régulariser rattaché à la vente", async () => {
    await open("tab-stock-0001");
    const no = await add("tab-stock-0001", "line-stock-01", 11);
    assert.equal(no.body.error.code, "INSUFFICIENT_STOCK");
    const off = await add("tab-stock-0001", "line-stock-02", 12, { offline: true });
    assert.equal(off.status, 201);
    assert.equal(await stock(), 0);
    const p = await pay("tab-stock-0001", { method: "CASH" });
    const gap = await StockGap.findOne({});
    assert.equal(gap.missingBase, 2);
    assert.equal(String(gap.saleId), p.body.sale._id);
    assert.equal(p.body.sale.offline, true);
  });

  it("partis sans payer : la note passe en dette ; note abandonnée : tout revient en stock", async () => {
    await open("tab-credit-001", "Salon VIP");
    await add("tab-credit-001", "line-credit-1", 4);
    const p = await pay("tab-credit-001", { method: "CREDIT", customerName: "Papa Jean", paidNow: 1400 });
    assert.equal(p.body.sale.payment.credited, 4000);
    const c = (await as(api().get("/api/v1/customers"))).body;
    assert.equal(c.receivables.total, 4000);

    await open("tab-cancel-001", "Table 2");
    await add("tab-cancel-001", "line-cancel-1", 2);
    assert.equal(await stock(), 4);
    assert.equal((await pay("tab-cancel-002", { method: "CASH" })).status, 404);
    const x = await as(api().post("/api/v1/tabs/tab-cancel-001/cancel").send({ reason: "Clients partis, bouteilles rendues" }));
    assert.equal(x.body.tab.status, "CANCELLED");
    assert.equal(await stock(), 6);
    await open("tab-empty-0001");
    assert.equal((await pay("tab-empty-0001", { method: "CASH" })).body.error.code, "TAB_EMPTY");
  });

  it("liste des tables dans les réglages", async () => {
    const r = await as(api().patch("/api/v1/settings").send({ tables: ["Table 1", "Table 2", "Salon VIP"] }));
    assert.deepEqual(r.body.structure.settings.tables, ["Table 1", "Table 2", "Salon VIP"]);
    assert.equal((await as(api().patch("/api/v1/settings").send({ tables: ["A", "a"] }))).status, 400);
  });
});
