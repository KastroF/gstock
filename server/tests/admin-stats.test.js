const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, createAdmin, activeMerchant, validRegistration } = require("./helpers");
const { milkProduct } = require("./fixtures");

describe("Statistiques de la plateforme (admin)", () => {
  let admin;
  const range = () => `from=${new Date(Date.now() - 86400000).toISOString()}&to=${new Date(Date.now() + 86400000).toISOString()}`;

  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await clearDb();
    admin = await createAdmin();
  });

  it("commerces actifs, ventes, inscriptions, dormants — et réservé aux admins", async () => {
    const a = await activeMerchant(admin);
    const b = await activeMerchant(admin, { phone: "077 22 22 22", business: { ...validRegistration().business, name: "Bar Le Palmier", businessType: "BAR" } });
    await api().post("/api/v1/auth/register").send(validRegistration({ phone: "077 33 33 33" })); // en attente
    const milk = await milkProduct(a);
    const box = milk.packagings.find((p) => p.isBase)._id;
    for (let i = 0; i < 3; i++)
      await api().post("/api/v1/sales").set("Authorization", `Bearer ${a}`).send({ idempotencyKey: `stat-sale-${i}`, lines: [{ productId: milk._id, packagingId: box, qty: 1 }], payment: { method: "CASH" } });

    const r = await api().get(`/api/v1/admin/stats?${range()}`).set("Authorization", `Bearer ${admin}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const s = r.body;
    assert.equal(s.structures.total, 3);
    assert.equal(s.structures.byStatus.APPROVED, 2);
    assert.equal(s.structures.byStatus.PENDING, 1);
    assert.equal(s.current.signups, 3);
    assert.equal(s.current.activeMerchants, 1);
    assert.equal(s.current.sales, 3);
    assert.equal(s.current.volume, 4050);
    assert.equal(s.series.reduce((x, d) => x + d.sales, 0), 3);
    assert.equal(s.topActive[0].name, "Supérette Bon Prix");
    assert.equal(s.dormant.count, 1);
    assert.equal(s.dormant.items[0].name, "Bar Le Palmier");
    assert.equal(s.products, 1);

    const forbidden = await api().get(`/api/v1/admin/stats?${range()}`).set("Authorization", `Bearer ${b}`);
    assert.equal(forbidden.status, 403);

    const list = (await api().get("/api/v1/admin/structures?status=APPROVED").set("Authorization", `Bearer ${admin}`)).body.items;
    const sup = list.find((x) => x.name === "Supérette Bon Prix");
    const detail = (await api().get(`/api/v1/admin/structures/${sup._id}`).set("Authorization", `Bearer ${admin}`)).body;
    assert.deepEqual([detail.activity.products, detail.activity.sales30d], [1, 3]);
    assert.ok(detail.activity.lastSaleAt);
  });
});
