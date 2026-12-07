const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, validRegistration, createAdmin } = require("./helpers");
const Notification = require("../src/models/Notification.model");
const AuditLog = require("../src/models/AuditLog.model");

describe("Validation des commerces par l'administration", () => {
  let adminToken, owner, structureId;
  const asAdmin = (req) => req.set("Authorization", `Bearer ${adminToken}`);
  const asOwner = (req) => req.set("Authorization", `Bearer ${owner.accessToken}`);

  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await clearDb();
    adminToken = await createAdmin();
    owner = (await api().post("/api/v1/auth/register").send(validRegistration())).body;
    structureId = owner.structure.id;
  });

  it("liste les demandes en attente avec recherche", async () => {
    const res = await asAdmin(api().get("/api/v1/admin/structures?status=PENDING&q=bon prix"));
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 1);
    assert.equal(res.body.items[0].ownerId.phone, "+241077123456");

    const byPhone = await asAdmin(api().get("/api/v1/admin/structures?q=077123"));
    assert.equal(byPhone.body.total, 1);

    const overview = await asAdmin(api().get("/api/v1/admin/overview"));
    assert.equal(overview.body.structures.PENDING, 1);
  });

  it("un commerçant n'accède pas à l'administration", async () => {
    const res = await asOwner(api().get("/api/v1/admin/structures"));
    assert.equal(res.status, 403);
  });

  it("valider active le compte existant, notifie et trace", async () => {
    const res = await asAdmin(api().post(`/api/v1/admin/structures/${structureId}/approve`));
    assert.equal(res.status, 200);
    assert.equal(res.body.structure.status, "APPROVED");

    // Le même jeton (même compte) voit maintenant le commerce actif.
    const me = await asOwner(api().get("/api/v1/auth/me"));
    assert.equal(me.body.user.status, "ACTIVE");
    assert.equal(me.body.structure.status, "APPROVED");

    assert.equal(await Notification.countDocuments({ type: "STRUCTURE_APPROVED" }), 1);
    assert.equal(await AuditLog.countDocuments({ action: "structure.approve" }), 1);
  });

  it("deux validations simultanées : une seule passe", async () => {
    const [a, b] = await Promise.all([
      asAdmin(api().post(`/api/v1/admin/structures/${structureId}/approve`)),
      asAdmin(api().post(`/api/v1/admin/structures/${structureId}/approve`)),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    assert.equal(await Notification.countDocuments({ type: "STRUCTURE_APPROVED" }), 1);
  });

  it("rejet : motif obligatoire et visible par le demandeur", async () => {
    const noReason = await asAdmin(api().post(`/api/v1/admin/structures/${structureId}/reject`).send({}));
    assert.equal(noReason.status, 400);

    await asAdmin(
      api().post(`/api/v1/admin/structures/${structureId}/reject`).send({ reason: "Commerce introuvable" })
    );
    const mine = await asOwner(api().get("/api/v1/registration/me"));
    assert.equal(mine.body.structure.status, "REJECTED");
    assert.equal(mine.body.structure.rejectionReason, "Commerce introuvable");

    const again = await asAdmin(api().post(`/api/v1/admin/structures/${structureId}/approve`));
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "INVALID_TRANSITION");
  });

  it("demande d'infos puis réponse du responsable : retour en attente", async () => {
    await asAdmin(
      api()
        .post(`/api/v1/admin/structures/${structureId}/request-info`)
        .send({ message: "Précisez votre adresse exacte" })
    );
    let mine = await asOwner(api().get("/api/v1/registration/me"));
    assert.equal(mine.body.structure.status, "INFO_REQUESTED");
    assert.equal(mine.body.structure.infoRequest.message, "Précisez votre adresse exacte");

    const answer = await asOwner(
      api()
        .patch("/api/v1/registration/me")
        .send({ answer: "Face à la pharmacie", business: { district: "Nzeng-Ayong carrefour" } })
    );
    assert.equal(answer.status, 200);
    assert.equal(answer.body.structure.status, "PENDING");
    assert.equal(answer.body.structure.district, "Nzeng-Ayong carrefour");

    const twice = await asOwner(api().patch("/api/v1/registration/me").send({ answer: "encore" }));
    assert.equal(twice.status, 409);
  });

  it("suspension : déconnexion immédiate, puis réactivation", async () => {
    await asAdmin(api().post(`/api/v1/admin/structures/${structureId}/approve`));
    await asAdmin(
      api().post(`/api/v1/admin/structures/${structureId}/suspend`).send({ reason: "Impayé" })
    );
    const revoked = await asOwner(api().get("/api/v1/auth/me"));
    assert.equal(revoked.status, 401);

    const login = await api().post("/api/v1/auth/login").send({ phone: "077123456", password: "secret123" });
    assert.equal(login.body.user.status, "SUSPENDED");
    assert.equal(login.body.structure.suspensionReason, "Impayé");

    const re = await asAdmin(api().post(`/api/v1/admin/structures/${structureId}/reactivate`));
    assert.equal(re.body.structure.status, "APPROVED");
  });

  it("mot de passe temporaire généré par l'admin", async () => {
    const res = await asAdmin(api().post(`/api/v1/admin/structures/${structureId}/reset-owner-password`));
    assert.match(res.body.temporaryPassword, /^\d{6}$/);
    const old = await api().post("/api/v1/auth/login").send({ phone: "077123456", password: "secret123" });
    assert.equal(old.status, 401);
    const fresh = await api()
      .post("/api/v1/auth/login")
      .send({ phone: "077123456", password: res.body.temporaryPassword });
    assert.equal(fresh.status, 200);
  });
});
