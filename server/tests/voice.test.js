const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startDb, stopDb, clearDb, api, createAdmin, activeMerchant } = require("./helpers");
const { milkProduct } = require("./fixtures");
const llm = require("../src/modules/voice/voice.llm");
const env = require("../src/config/env");
const VoiceUsage = require("../src/models/VoiceUsage.model");

describe("Assistant vocal", () => {
  let admin, shop, other, milk, beer, calls;
  const as = (tok) => (r) => r.set("Authorization", `Bearer ${tok}`);
  const parse = (tok, body) => as(tok)(api().post("/api/v1/voice/parse").send(body));
  // Faux modèle : rejoue une réponse fixée et garde la requête pour inspection.
  const answer = (output) => llm.setExtractor(async (req) => (calls.push(req), { output, usage: { inputTokens: 900, outputTokens: 120 } }));

  before(async () => {
    await startDb();
    await clearDb();
    admin = await createAdmin();
    shop = await activeMerchant(admin);
    other = await activeMerchant(admin, { phone: "077 55 55 55" });
    milk = await milkProduct(shop);
    beer = await milkProduct(shop, { name: "Régab", packagings: [{ key: "casier", label: "Casier de 12", presentationCode: "CASIER", qtyInBase: 12, sellable: true }], natureCode: "LIQUIDE", presentationCode: "BOUTEILLE", baseUnit: { code: "BOUTEILLE", label: "Bouteille" }, purchase: { packagingKey: "casier", unitPrice: 6000, qty: 1, charges: [] }, prices: [{ packagingKey: "base", salePrice: 600 }], initialStock: { packagingKey: "base", qty: 30 } });
    await milkProduct(other, { name: "Castel Beer" });
  });
  beforeEach(async () => {
    calls = [];
    await VoiceUsage.deleteMany({});
  });
  after(async () => {
    llm.setExtractor(null);
    await stopDb();
  });

  it("vente : les alias redeviennent les produits et conditionnements du commerce", async () => {
    answer({ items: [{ heard: "deux régab", product: "P2", packaging: null, qty: 2 }, { heard: "un carton de nido", product: "P1", packaging: "P1.2", qty: 1 }, { heard: "une fanta", product: null, packaging: null, qty: 1 }] });
    const r = await parse(shop, { kind: "sale", text: "deux régab, un carton de nido et une fanta" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [a, b, c] = r.body.fields.items;
    assert.equal(a.productId, String(beer._id));
    assert.equal(a.packagingId, null);
    assert.equal(b.productId, String(milk._id));
    assert.equal(b.packagingLabel, "Carton de 24");
    assert.equal(c.productId, null);
    assert.equal(c.heard, "une fanta");
    // Le catalogue envoyé au modèle ne contient que les produits du commerce.
    assert.match(calls[0].user, /Lait Nido/);
    assert.doesNotMatch(calls[0].user, /Castel/);
    assert.equal(r.body.remaining, env.voiceDailyQuota - 1);
  });

  it("alias inventé ou conditionnement d'un autre produit : ignoré", async () => {
    answer({ items: [{ heard: "x", product: "P9", packaging: "P9.1", qty: 3 }, { heard: "y", product: "P2", packaging: "P1.2", qty: -4 }] });
    const r = await parse(shop, { kind: "sale", text: "trois trucs" });
    assert.deepEqual(r.body.fields.items.map((i) => [i.productId, i.packagingId, i.qty]), [[null, null, 3], [String(beer._id), null, null]]);
  });

  it("approvisionnement : prix déduit du total de ligne, frais repris", async () => {
    answer({ supplier: "Cecado", items: [{ heard: "2 cartons de lait", product: "P1", packaging: "P1.2", qty: 2, unitPrice: null, lineTotal: 48000 }], transport: 3000, otherFees: null });
    const r = await parse(shop, { kind: "supply", text: "j'ai pris deux cartons de lait à quarante-huit mille chez Cecado, transport trois mille" });
    const [line] = r.body.fields.items;
    assert.equal(line.unitPrice, 24000);
    assert.equal(line.packagingId, String(milk.packagings.find((k) => !k.isBase)._id));
    assert.equal(r.body.fields.transport, 3000);
    assert.equal(r.body.fields.supplier, "Cecado");
  });

  it("inventaire : quantité comptée convertie en unités de base", async () => {
    answer({ items: [{ heard: "deux casiers de régab", product: "P2", packaging: "P2.2", qty: 2 }] });
    const r = await parse(shop, { kind: "inventory", text: "régab il reste deux casiers" });
    assert.equal(r.body.fields.items[0].countedBase, 24);
  });

  it("dépense et produit : seuls les codes connus sont gardés", async () => {
    answer({ categoryCode: "ELECTRICITE", amount: 15000, label: "Facture SEEG" });
    const e = await parse(shop, { kind: "expense", text: "facture seeg quinze mille" });
    assert.deepEqual(e.body.fields, { categoryCode: "ELECTRICITE", amount: 15000, label: "Facture SEEG" });
    assert.match(calls[0].schema.properties.categoryCode.anyOf[0].enum.join(","), /LOYER/);

    answer({ name: "Huile Dinor", content: "1 L", natureCode: "LIQUIDE", sellUnitCode: "BOUTEILLE", boughtInBulk: true, bulkPresentationCode: "INVENTE", unitsPerBulk: 12, purchasePrice: 18000, purchasePriceIsForBulk: true, unitSalePrice: 1800, bulkSalePrice: null, initialQty: 3, initialQtyIsBulk: true });
    const p = await parse(shop, { kind: "product", text: "huile dinor un litre, carton de 12 à 18000, je vends 1800" });
    assert.equal(p.body.fields.bulkPresentationCode, null);
    assert.equal(p.body.fields.unitsPerBulk, 12);
    assert.equal(p.body.fields.sellUnitCode, "BOUTEILLE");
  });

  it("quota journalier par commerce ; un échec du modèle n'est pas décompté", async () => {
    const saved = env.voiceDailyQuota;
    env.voiceDailyQuota = 2;
    try {
      llm.setExtractor(async () => {
        const { AppError, ERROR_CODES } = require("../src/lib/errors");
        throw new AppError(503, ERROR_CODES.VOICE_UNAVAILABLE);
      });
      assert.equal((await parse(shop, { kind: "sale", text: "deux régab" })).status, 503);
      answer({ items: [] });
      assert.equal((await parse(shop, { kind: "sale", text: "deux régab" })).status, 200);
      assert.equal((await parse(shop, { kind: "sale", text: "deux régab" })).status, 200);
      const blocked = await parse(shop, { kind: "sale", text: "deux régab" });
      assert.equal(blocked.status, 429);
      assert.equal(blocked.body.error.code, "VOICE_QUOTA");
      // L'autre commerce a son propre quota.
      assert.equal((await parse(other, { kind: "sale", text: "une castel" })).status, 200);
      const u = await VoiceUsage.findOne({ count: 2 });
      assert.equal(u.inputTokens, 1800);
    } finally {
      env.voiceDailyQuota = saved;
    }
  });

  it("sans clé d'API : service indisponible, rien n'est décompté ; entrée invalide refusée", async () => {
    llm.setExtractor(null);
    const r = await parse(shop, { kind: "sale", text: "deux régab" });
    assert.equal(r.status, 503);
    assert.equal(r.body.error.code, "VOICE_UNAVAILABLE");
    assert.equal(await VoiceUsage.countDocuments({ count: { $gt: 0 } }), 0);
    assert.equal((await parse(shop, { kind: "vol", text: "deux régab" })).status, 400);
    assert.equal((await parse(shop, { kind: "sale", text: "" })).status, 400);
    assert.equal((await api().post("/api/v1/voice/parse").send({ kind: "sale", text: "x y" })).status, 401);
  });
});
