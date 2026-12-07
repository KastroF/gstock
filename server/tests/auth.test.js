const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, validRegistration } = require("./helpers");
const User = require("../src/models/User.model");
const Structure = require("../src/models/Structure.model");

describe("Inscription et connexion", () => {
  before(startDb);
  after(stopDb);
  beforeEach(clearDb);

  it("crée le responsable et son commerce en PENDING, sans second compte", async () => {
    const res = await api().post("/api/v1/auth/register").send(validRegistration());
    assert.equal(res.status, 201);
    assert.ok(res.body.accessToken && res.body.refreshToken);
    assert.equal(res.body.user.phone, "+241077123456");
    assert.equal(res.body.user.status, "PENDING");
    assert.equal(res.body.structure.status, "PENDING");
    assert.equal(await User.countDocuments(), 1);
    const s = await Structure.findOne();
    assert.equal(String(s.ownerId), res.body.user.id);
    assert.equal(s.statusHistory.length, 1);
  });

  it("refuse un numéro déjà en base, quelle que soit son écriture", async () => {
    await api().post("/api/v1/auth/register").send(validRegistration());
    const res = await api()
      .post("/api/v1/auth/register")
      .send(validRegistration({ phone: "+241 077-12-34-56" }));
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "PHONE_TAKEN");
    assert.equal(await Structure.countDocuments(), 1);
  });

  it("deux inscriptions simultanées du même numéro : une seule réussit", async () => {
    const [a, b] = await Promise.all([
      api().post("/api/v1/auth/register").send(validRegistration()),
      api().post("/api/v1/auth/register").send(validRegistration({ phone: "77123456" })),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [201, 409]);
    assert.equal(await User.countDocuments(), 1);
    assert.equal(await Structure.countDocuments(), 1);
  });

  it("refuse un numéro invalide et les champs manquants", async () => {
    const bad = await api().post("/api/v1/auth/register").send(validRegistration({ phone: "12" }));
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, "INVALID_PHONE");

    const missing = await api()
      .post("/api/v1/auth/register")
      .send(validRegistration({ business: { name: "", businessType: "AUTRE", district: "x", city: "y" } }));
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error.code, "VALIDATION_FAILED");
    assert.ok(missing.body.error.details.fields["business.name"]);
    assert.ok(missing.body.error.details.fields["business.businessTypeOther"]);
  });

  it("connexion possible en attente, refusée avec un mauvais mot de passe", async () => {
    await api().post("/api/v1/auth/register").send(validRegistration());
    const ok = await api().post("/api/v1/auth/login").send({ phone: "+241077123456", password: "secret123" });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.structure.status, "PENDING");

    const ko = await api().post("/api/v1/auth/login").send({ phone: "077123456", password: "nope" });
    assert.equal(ko.status, 401);
    assert.equal(ko.body.error.code, "INVALID_CREDENTIALS");

    const unknown = await api().post("/api/v1/auth/login").send({ phone: "074000000", password: "x" });
    assert.equal(unknown.body.error.code, "INVALID_CREDENTIALS");
  });

  it("me, rafraîchissement et changement de langue", async () => {
    const reg = await api().post("/api/v1/auth/register").send(validRegistration({ language: "ar" }));
    const auth = { Authorization: `Bearer ${reg.body.accessToken}` };
    const me = await api().get("/api/v1/auth/me").set(auth);
    assert.equal(me.body.user.language, "ar");

    const lang = await api().patch("/api/v1/auth/me/language").set(auth).send({ language: "fr" });
    assert.equal(lang.body.user.language, "fr");

    const r = await api().post("/api/v1/auth/refresh").send({ refreshToken: reg.body.refreshToken });
    assert.equal(r.status, 200);
    assert.ok(r.body.accessToken);

    const noToken = await api().get("/api/v1/auth/me");
    assert.equal(noToken.status, 401);
  });
});
