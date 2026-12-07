/**
 * Recette : une journée complète chez une épicerie et chez un bar, puis
 * contrôles transverses — cloisonnement entre commerces, stock = somme des
 * mouvements, chiffres du tableau de bord = somme des opérations.
 */
const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, createAdmin, activeMerchant, validRegistration } = require("./helpers");
const { milkProduct } = require("./fixtures");
const Product = require("../src/models/Product.model");
const StockMovement = require("../src/models/StockMovement.model");
const Sale = require("../src/models/Sale.model");
const Expense = require("../src/models/Expense.model");

const range = `from=${new Date(Date.now() - 86400000).toISOString()}&to=${new Date(Date.now() + 86400000).toISOString()}`;
let n = 0;
const key = (p = "k") => `${p}-${String(++n).padStart(6, "0")}-recette`;

describe("Recette : journée type et contrôles transverses", () => {
  let admin, shop, bar, milk, box, carton, beer, bottle;
  const as = (tok) => (r) => r.set("Authorization", `Bearer ${tok}`);

  before(async () => {
    await startDb();
    await clearDb();
    admin = await createAdmin();
    shop = await activeMerchant(admin);
    bar = await activeMerchant(admin, { phone: "077 55 55 55", business: { ...validRegistration().business, name: "Bar Le Palmier", businessType: "BAR" } });
    milk = await milkProduct(shop);
    box = milk.packagings.find((p) => p.isBase)._id;
    carton = milk.packagings.find((p) => !p.isBase)._id;
    beer = await milkProduct(bar, { name: "Régab", initialStock: { packagingKey: "base", qty: 24 } });
    bottle = beer.packagings.find((p) => p.isBase)._id;
  });
  after(stopDb);

  it("épicerie : achat, ventes, crédit et remboursement, vente hors connexion, dépense, inventaire", async () => {
    const S = as(shop);
    const ok = (r, code = 201) => (assert.equal(r.status, code, JSON.stringify(r.body)), r.body);
    // Achat d'1 carton à 26 400 F + 600 F de transport → coût moyen inchangé (1 125 F).
    ok(await S(api().post("/api/v1/supplies").send({ idempotencyKey: key("sup"), lines: [{ productId: milk._id, packagingId: carton, qty: 1, unitPrice: 26400 }], charges: [{ type: "TRANSPORT", amount: 600 }] })));
    // Ventes : 5 boîtes cash, 1 carton Mobile Money, 3 boîtes à crédit (acompte 1 050).
    ok(await S(api().post("/api/v1/sales").send({ idempotencyKey: key("s"), lines: [{ productId: milk._id, packagingId: box, qty: 5 }], payment: { method: "CASH", received: 10000 } })));
    ok(await S(api().post("/api/v1/sales").send({ idempotencyKey: key("s"), lines: [{ productId: milk._id, packagingId: carton, qty: 1 }], payment: { method: "MOBILE_MONEY" } })));
    const credit = ok(await S(api().post("/api/v1/sales").send({ idempotencyKey: key("s"), lines: [{ productId: milk._id, packagingId: box, qty: 3 }], payment: { method: "CREDIT", customerName: "Maman Rose", paidNow: 1050 } }))).sale;
    assert.equal(credit.payment.credited, 3000);
    const rose = (await S(api().get("/api/v1/customers"))).body.items[0];
    ok(await S(api().post(`/api/v1/customers/${rose._id}/payments`).send({ amount: 1000, method: "CASH", idempotencyKey: key("pay") })));
    // Une vente annulée ne compte nulle part.
    const wrong = ok(await S(api().post("/api/v1/sales").send({ idempotencyKey: key("s"), lines: [{ productId: milk._id, packagingId: box, qty: 2 }], payment: { method: "CASH" } }))).sale;
    ok(await S(api().post(`/api/v1/sales/${wrong._id}/cancel`).send({ reason: "Erreur de saisie" })), 200);
    // Dépense + dépense annulée.
    ok(await S(api().post("/api/v1/expenses").send({ idempotencyKey: key("e"), categoryCode: "ELECTRICITE", amount: 15000 })));
    const exp = ok(await S(api().post("/api/v1/expenses").send({ idempotencyKey: key("e"), categoryCode: "AUTRE", amount: 500 }))).expense;
    ok(await S(api().post(`/api/v1/expenses/${exp._id}/cancel`).send({ reason: "Doublon" })), 200);
    // Stock : 48 + 24 − 5 − 24 − 3 = 40. Inventaire : 37 comptés → 2 cassés, 1 consommé.
    const inv = (await S(api().post("/api/v1/inventories").send({}))).body.inventory;
    await S(api().put(`/api/v1/inventories/${inv._id}/counts`).send({ counts: [{ productId: milk._id, countedBase: 37 }] }));
    ok(await S(api().post(`/api/v1/inventories/${inv._id}/validate`).send({ lines: [{ productId: milk._id, theoreticalBase: 40, breakdown: { BREAKAGE: 2, INTERNAL_USE: 1 } }] })), 200);
    // Vente hors connexion au-delà du stock : enregistrée, stock à 0, écart signalé.
    ok(await S(api().post("/api/v1/sales").send({ idempotencyKey: key("s"), offline: true, lines: [{ productId: milk._id, packagingId: box, qty: 40 }], payment: { method: "CASH" } })));
    assert.equal((await Product.findById(milk._id)).stock.qtyBase, 0);
    assert.equal((await S(api().get("/api/v1/stock-gaps"))).body.items[0].missingBase, 3);

    const d = (await S(api().get(`/api/v1/reports/dashboard?${range}`))).body;
    const sales = await Sale.find({ structureId: (await Product.findById(milk._id)).structureId, status: "COMPLETED" });
    const revenue = sales.reduce((a, s) => a + s.total, 0);
    assert.equal(d.current.revenue, revenue);
    assert.equal(d.current.revenue, 6750 + 30000 + 4050 + 54000);
    assert.equal(d.current.count, 4);
    assert.equal(d.current.expenses, 15000);
    assert.equal(d.current.losses, 3 * 1125);
    assert.equal(d.current.result, d.current.grossMargin - 15000 - 3375);
    assert.equal(d.receivables.total, 2000);
    assert.equal(d.openGaps, 1);
    assert.equal(Object.values(d.byPayment).reduce((a, x) => a + x.amount, 0), revenue);
  });

  it("bar : deux tables servies, une payée, une passée en dette, une erreur retirée", async () => {
    const B = as(bar);
    await B(api().post("/api/v1/tabs").send({ clientId: "tab-recette-t1", tableLabel: "Table 1" }));
    await B(api().post("/api/v1/tabs").send({ clientId: "tab-recette-t2", tableLabel: "Salon VIP" }));
    for (const [tab, qty, id] of [["tab-recette-t1", 3, "l-1"], ["tab-recette-t1", 2, "l-2"], ["tab-recette-t2", 4, "l-3"], ["tab-recette-t2", 1, "l-4"]])
      assert.equal((await B(api().post(`/api/v1/tabs/${tab}/lines`).send({ lineId: `${id}-recette`, productId: beer._id, packagingId: bottle, qty }))).status, 201);
    await B(api().post("/api/v1/tabs/tab-recette-t2/lines/l-4-recette/remove").send({}));
    assert.equal((await Product.findById(beer._id)).stock.qtyBase, 24 - 9);
    const p1 = (await B(api().post("/api/v1/tabs/tab-recette-t1/pay").send({ idempotencyKey: key("tab"), payment: { method: "CASH", received: 10000 } }))).body;
    assert.equal(p1.sale.total, 6750);
    assert.equal(p1.sale.payment.change, 3250);
    const p2 = (await B(api().post("/api/v1/tabs/tab-recette-t2/pay").send({ idempotencyKey: key("tab"), payment: { method: "CREDIT", customerName: "Papa Jean" } }))).body;
    assert.equal(p2.sale.payment.credited, 5400);
    const d = (await B(api().get(`/api/v1/reports/dashboard?${range}`))).body;
    assert.equal(d.current.revenue, 12150);
    assert.equal(d.receivables.total, 5400);
    assert.equal(d.current.cogs, 9 * 1125);
  });

  it("cloisonnement : un commerce ne voit ni ne touche jamais les données d'un autre", async () => {
    const B = as(bar);
    const shopSale = await Sale.findOne({ "lines.productId": milk._id });
    const shopExpense = await Expense.findOne({});
    const rose = (await as(shop)(api().get("/api/v1/customers"))).body.items[0];
    const checks = [
      await B(api().get(`/api/v1/products/${milk._id}`)),
      await B(api().patch(`/api/v1/products/${milk._id}`).send({ name: "Piraté" })),
      await B(api().get(`/api/v1/sales/${shopSale._id}`)),
      await B(api().post(`/api/v1/sales/${shopSale._id}/cancel`).send({ reason: "Intrusion" })),
      await B(api().get(`/api/v1/customers/${rose._id}`)),
      await B(api().post(`/api/v1/customers/${rose._id}/payments`).send({ amount: 100, method: "CASH", idempotencyKey: key("x") })),
      await B(api().post(`/api/v1/expenses/${shopExpense._id}/cancel`).send({ reason: "Intrusion" })),
    ];
    for (const r of checks) assert.ok([400, 404].includes(r.status), `${r.req.method} ${r.req.path} → ${r.status}`);
    const sale = await B(api().post("/api/v1/sales").send({ idempotencyKey: key("x"), lines: [{ productId: milk._id, packagingId: box, qty: 1 }], payment: { method: "CASH" } }));
    assert.equal(sale.status, 400);
    const list = (await B(api().get("/api/v1/products"))).body.items;
    assert.deepEqual(list.map((p) => p.name), ["Régab"]);
    assert.equal((await Product.findById(milk._id)).name, "Lait Nido");
    // Ni commerçant vers l'admin, ni admin vers les données d'un commerce.
    assert.equal((await B(api().get("/api/v1/admin/stats?" + range))).status, 403);
    assert.equal((await as(admin)(api().get("/api/v1/products"))).status, 403);
    assert.equal((await api().get("/api/v1/products")).status, 401);
  });

  it("commerce suspendu : plus aucun accès ; réactivé : tout est intact", async () => {
    const list = (await as(admin)(api().get("/api/v1/admin/structures?status=APPROVED"))).body.items;
    const palmier = list.find((s) => s.name === "Bar Le Palmier");
    await as(admin)(api().post(`/api/v1/admin/structures/${palmier._id}/suspend`).send({ reason: "Contrôle" }));
    const blocked = await as(bar)(api().get("/api/v1/products"));
    // Sessions fermées à la suspension (401) ou accès refusé (403) : dans les deux cas, plus rien.
    assert.ok([401, 403].includes(blocked.status));
    await as(admin)(api().post(`/api/v1/admin/structures/${palmier._id}/reactivate`).send({}));
    const login = await api().post("/api/v1/auth/login").send({ phone: "077 55 55 55", password: "secret123" });
    bar = login.body.accessToken;
    assert.equal((await as(bar)(api().get("/api/v1/products"))).body.items.length, 1);
  });

  it("invariant : pour chaque produit, stock = somme de ses mouvements", async () => {
    for (const p of await Product.find({})) {
      const [agg] = await StockMovement.aggregate([{ $match: { productId: p._id } }, { $group: { _id: null, q: { $sum: "$qtyBase" } } }]);
      assert.equal(agg?.q || 0, p.stock.qtyBase, `${p.name} : mouvements ${agg?.q} ≠ stock ${p.stock.qtyBase}`);
    }
  });
});
