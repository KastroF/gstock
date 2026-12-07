/**
 * Assistant vocal : le téléphone transcrit la parole, le serveur transforme le
 * texte en champs de formulaire. Rien n'est enregistré ici : l'app pré-remplit
 * le formulaire et le commerçant confirme. Les produits sont désignés au modèle
 * par des alias courts (P1, P1.2…) pris dans le catalogue DU commerce : il ne
 * peut donc jamais désigner le produit d'un autre commerce.
 */
const Product = require("../../models/Product.model");
const VoiceUsage = require("../../models/VoiceUsage.model");
const catalog = require("../catalog/catalog.service");
const env = require("../../config/env");
const { AppError, ERROR_CODES } = require("../../lib/errors");
const { extract } = require("./voice.llm");

const KINDS = ["sale", "supply", "expense", "inventory", "product"];
const MAX_PRODUCTS = 400;

const nullable = (schema) => ({ anyOf: [schema, { type: "null" }] });
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const INT = { type: "integer" };
const STR = { type: "string" };

const itemSchema = (extra = {}) =>
  obj({
    heard: { type: "string", description: "Les mots prononcés pour cet article, tels quels." },
    product: nullable({ type: "string", description: "Alias du produit du catalogue (ex. P3), null si aucun ne correspond." }),
    packaging: nullable({ type: "string", description: "Alias du conditionnement (ex. P3.2), null si non précisé." }),
    qty: nullable(INT),
    ...extra,
  });

function schemaFor(kind, options) {
  const codes = (k) => options[k].map((o) => o.code);
  switch (kind) {
    case "sale":
      return obj({ items: { type: "array", items: itemSchema() } });
    case "inventory":
      return obj({ items: { type: "array", items: itemSchema() } });
    case "supply":
      return obj({
        supplier: nullable(STR),
        items: {
          type: "array",
          items: itemSchema({
            unitPrice: nullable({ type: "integer", description: "Prix d'achat d'UN conditionnement, en FCFA." }),
            lineTotal: nullable({ type: "integer", description: "Montant total payé pour la ligne, si c'est ce qui est dit." }),
          }),
        },
        transport: nullable({ type: "integer", description: "Frais de transport et livraison, FCFA." }),
        otherFees: nullable({ type: "integer", description: "Autres frais d'achat (manutention…), FCFA." }),
      });
    case "expense":
      return obj({
        categoryCode: nullable({ type: "string", enum: codes("EXPENSE_CATEGORY") }),
        amount: nullable(INT),
        label: nullable({ type: "string", description: "Libellé court en français, ex. « Facture SEEG novembre »." }),
      });
    case "product":
      return obj({
        name: nullable({ type: "string", description: "Nom du produit avec la marque, sans la contenance. Ex. « Lait Nido »." }),
        content: nullable({ type: "string", description: "Contenance d'une unité vendue, ex. « 400 g », « 65 cl »." }),
        natureCode: nullable({ type: "string", enum: codes("NATURE") }),
        sellUnitCode: nullable({ type: "string", enum: codes("UNIT"), description: "Ce que le client achète à l'unité." }),
        boughtInBulk: nullable({ type: "boolean", description: "Vrai si le commerçant l'achète en carton/casier/sac de plusieurs unités." }),
        bulkPresentationCode: nullable({ type: "string", enum: codes("PRESENTATION") }),
        unitsPerBulk: nullable(INT),
        purchasePrice: nullable({ type: "integer", description: "Prix d'achat dit, FCFA." }),
        purchasePriceIsForBulk: nullable({ type: "boolean", description: "Vrai si le prix d'achat est celui du carton/casier entier." }),
        unitSalePrice: nullable({ type: "integer", description: "Prix de vente d'une unité, FCFA." }),
        bulkSalePrice: nullable({ type: "integer", description: "Prix de vente du carton/casier entier, s'il est dit." }),
        initialQty: nullable(INT),
        initialQtyIsBulk: nullable({ type: "boolean", description: "Vrai si la quantité en stock est comptée en cartons/casiers." }),
      });
    default:
      throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { kind: "invalid" } });
  }
}

const SYSTEM = `Tu aides des commerçants du Gabon (boutiques, épiceries, bars) qui lisent et écrivent peu.
Ils dictent une phrase à leur téléphone, en français parlé ou en arabe (souvent dialectal), parfois mélangés. La transcription automatique peut contenir des fautes.
Ta tâche : remplir les champs demandés à partir de la phrase, sans rien enregistrer ni calculer d'autre.

Règles :
- Les montants sont en francs CFA, sans décimales. Convertis les nombres dits en lettres : « vingt-quatre mille » = 24000, « deux mille cinq » = 2500, « cinq cents » = 500, « un million deux » = 1200000. « mille » seul = 1000. « 5 balles » = 5 F, « une brique » = 10000 (argot local).
- N'invente jamais : un champ non dit reste null. Ne déduis pas un prix d'un autre.
- Produits : relie chaque article dit au produit du catalogue qui correspond le mieux par le sens (marque, surnom, faute de transcription : « nido » → Lait Nido, « régab » → Régab, « castel » → Castel Beer). Si aucun ne correspond vraiment, product = null et garde les mots dans heard.
- Conditionnement : choisis-le seulement s'il est dit (« un carton », « un casier », « une boîte ») ; sinon null.
- Une phrase peut contenir plusieurs articles : une entrée par article.`;

function catalogText(products) {
  const lines = [];
  const aliases = new Map();
  products.forEach((p, i) => {
    const pa = `P${i + 1}`;
    aliases.set(pa, { product: p });
    const packs = p.packagings
      .filter((k) => k.active !== false)
      .map((k, j) => {
        const ka = `${pa}.${j + 1}`;
        aliases.set(ka, { product: p, packaging: k });
        return `${ka}=${k.label}${k.isBase ? "" : ` (${k.qtyInBase} ${p.baseUnit.label})`}`;
      });
    lines.push(`${pa} | ${p.name} | ${packs.join(", ")}`);
  });
  return { text: lines.join("\n") || "(catalogue vide)", aliases };
}

const today = () => new Date().toISOString().slice(0, 10);

async function reserveQuota(structureId) {
  const usage = await VoiceUsage.findOneAndUpdate(
    { structureId, day: today() },
    { $inc: { count: 1 } },
    { upsert: true, new: true }
  );
  if (usage.count > env.voiceDailyQuota) {
    await VoiceUsage.updateOne({ _id: usage._id }, { $inc: { count: -1 } });
    throw new AppError(429, ERROR_CODES.VOICE_QUOTA, { quota: env.voiceDailyQuota });
  }
  return usage;
}

const posInt = (n) => (Number.isInteger(n) && n > 0 ? n : null);
const amount = (n) => (Number.isInteger(n) && n >= 0 && n <= 1_000_000_000 ? n : null);

/** Remplace les alias par les vrais identifiants ; tout alias inconnu devient null. */
function resolveItem(item, aliases) {
  const hit = item.product ? aliases.get(item.product) : null;
  const product = hit?.product || null;
  let packaging = item.packaging ? aliases.get(item.packaging)?.packaging : null;
  if (packaging && (!product || !product.packagings.some((k) => k._id.equals(packaging._id)))) packaging = null;
  return {
    heard: String(item.heard || "").slice(0, 120),
    productId: product ? String(product._id) : null,
    productName: product ? product.name : null,
    packagingId: packaging ? String(packaging._id) : null,
    packagingLabel: packaging ? packaging.label : null,
    qtyInBase: packaging ? packaging.qtyInBase : 1,
    qty: posInt(item.qty),
  };
}

function shape(kind, out, aliases, options) {
  const opt = (k, v) => (v && options[k].some((o) => o.code === v) ? v : null);
  const items = () => (Array.isArray(out.items) ? out.items.slice(0, 50).map((it) => ({ it, r: resolveItem(it, aliases) })) : []);
  switch (kind) {
    case "sale":
      return { items: items().map(({ r }) => r) };
    case "inventory":
      return { items: items().map(({ r }) => ({ ...r, countedBase: r.qty == null ? null : r.qty * r.qtyInBase })) };
    case "supply":
      return {
        supplier: out.supplier ? String(out.supplier).slice(0, 120) : null,
        items: items().map(({ it, r }) => {
          let unitPrice = amount(it.unitPrice);
          const total = amount(it.lineTotal);
          if (unitPrice == null && total != null && r.qty) unitPrice = Math.round(total / r.qty);
          return { ...r, unitPrice };
        }),
        transport: amount(out.transport),
        otherFees: amount(out.otherFees),
      };
    case "expense":
      return {
        categoryCode: opt("EXPENSE_CATEGORY", out.categoryCode),
        amount: amount(out.amount) || null,
        label: out.label ? String(out.label).slice(0, 120) : null,
      };
    case "product":
      return {
        name: out.name ? String(out.name).slice(0, 100) : null,
        content: out.content ? String(out.content).slice(0, 20) : null,
        natureCode: opt("NATURE", out.natureCode),
        sellUnitCode: opt("UNIT", out.sellUnitCode),
        boughtInBulk: typeof out.boughtInBulk === "boolean" ? out.boughtInBulk : null,
        bulkPresentationCode: opt("PRESENTATION", out.bulkPresentationCode),
        unitsPerBulk: posInt(out.unitsPerBulk) && out.unitsPerBulk > 1 ? out.unitsPerBulk : null,
        purchasePrice: amount(out.purchasePrice),
        purchasePriceIsForBulk: typeof out.purchasePriceIsForBulk === "boolean" ? out.purchasePriceIsForBulk : null,
        unitSalePrice: amount(out.unitSalePrice),
        bulkSalePrice: amount(out.bulkSalePrice),
        initialQty: Number.isInteger(out.initialQty) && out.initialQty >= 0 ? out.initialQty : null,
        initialQtyIsBulk: typeof out.initialQtyIsBulk === "boolean" ? out.initialQtyIsBulk : null,
      };
  }
}

const TASKS = {
  sale: "Le commerçant dicte ce que le client prend (vente ou consommation à une table). Liste les articles et quantités.",
  inventory: "Le commerçant compte son stock et dit, pour chaque produit, combien il en reste. Liste les articles et quantités comptées.",
  supply: "Le commerçant dicte un achat chez son fournisseur : produits, quantités, prix d'achat, frais de transport ou autres frais.",
  expense: "Le commerçant dicte une dépense générale du commerce (loyer, électricité, salaire…) : catégorie, montant, libellé.",
  product: "Le commerçant décrit un nouveau produit : nom, contenance, comment il le vend à l'unité, s'il l'achète en carton (et combien d'unités dedans), prix d'achat, prix de vente, stock actuel.",
};

/** Analyse une note vocale transcrite. */
async function parse(structureId, { kind, text, lang }) {
  if (!KINDS.includes(kind)) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { kind: "invalid" } });
  const options = await catalog.listOptions(structureId);
  const needsCatalog = kind !== "expense" && kind !== "product";
  const products = needsCatalog
    ? await Product.find({ structureId, active: true }).sort({ nameKey: 1 }).limit(MAX_PRODUCTS).lean()
    : [];
  const { text: catText, aliases } = catalogText(products);
  const labels = (k) => options[k].map((o) => (o.label ? `${o.code} (${o.label})` : o.code)).join(", ");

  const parts = [`Tâche : ${TASKS[kind]}`];
  if (needsCatalog) parts.push(`Catalogue du commerce (alias | nom | conditionnements) :\n${catText}`);
  if (kind === "expense") parts.push(`Catégories possibles : ${labels("EXPENSE_CATEGORY")}`);
  if (kind === "product") {
    parts.push(`Natures : ${labels("NATURE")}\nUnités de vente : ${labels("UNIT")}\nPrésentations de gros : ${labels("PRESENTATION")}`);
  }
  parts.push(`Langue de l'application : ${lang === "ar" ? "arabe" : "français"}.`);
  parts.push(`Phrase dictée :\n"""${text}"""`);

  const usage = await reserveQuota(structureId);
  let result;
  try {
    result = await extract({ system: SYSTEM, user: parts.join("\n\n"), schema: schemaFor(kind, options) });
  } catch (err) {
    if (!err.usage) await VoiceUsage.updateOne({ _id: usage._id }, { $inc: { count: -1 } });
    else await VoiceUsage.updateOne({ _id: usage._id }, { $inc: { inputTokens: err.usage.inputTokens, outputTokens: err.usage.outputTokens } });
    throw err;
  }
  await VoiceUsage.updateOne(
    { _id: usage._id },
    { $inc: { inputTokens: result.usage?.inputTokens || 0, outputTokens: result.usage?.outputTokens || 0 } }
  );
  return {
    kind,
    fields: shape(kind, result.output || {}, aliases, options),
    remaining: Math.max(0, env.voiceDailyQuota - usage.count),
  };
}

module.exports = { parse, KINDS };
