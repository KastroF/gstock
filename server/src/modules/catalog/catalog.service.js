const CatalogOption = require("../../models/CatalogOption.model");
const { DEFAULT_CATALOG, CATALOG_KINDS, toCode } = require("@gstock/shared");
const { AppError, ERROR_CODES } = require("../../lib/errors");

/** Listes du commerçant : valeurs par défaut + les siennes. */
async function listOptions(structureId) {
  const custom = await CatalogOption.find({ structureId, active: true }).sort({ createdAt: 1 });
  const out = {};
  for (const kind of CATALOG_KINDS) {
    out[kind] = [
      ...DEFAULT_CATALOG[kind].map((code) => ({ code, label: null, custom: false })),
      ...custom.filter((o) => o.kind === kind).map((o) => ({ code: o.code, label: o.label, custom: true })),
    ];
  }
  return out;
}

/** Ajoute une valeur libre ; renvoie l'existante si le code existe déjà (défaut ou perso). */
async function addOption(structureId, kind, label) {
  const code = toCode(label);
  if (!code) throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { label: "required" } });
  if (DEFAULT_CATALOG[kind].includes(code)) return { code, label: null, custom: false };
  const opt = await CatalogOption.findOneAndUpdate(
    { structureId, kind, code },
    { $setOnInsert: { label: label.trim() }, $set: { active: true } },
    { upsert: true, new: true }
  );
  return { code: opt.code, label: opt.label, custom: true };
}

/** Vérifie qu'un code existe pour ce commerçant (défaut ou perso). */
async function assertOption(structureId, kind, code, field) {
  if (DEFAULT_CATALOG[kind].includes(code)) return;
  if (await CatalogOption.exists({ structureId, kind, code, active: true })) return;
  throw new AppError(400, ERROR_CODES.VALIDATION_FAILED, { fields: { [field]: "unknownOption" } });
}

/** Libellé d'un code : celui du commerçant, sinon null (l'app traduit le code). */
async function labelOf(structureId, kind, code) {
  if (DEFAULT_CATALOG[kind].includes(code)) return null;
  const o = await CatalogOption.findOne({ structureId, kind, code });
  return o ? o.label : null;
}

module.exports = { listOptions, addOption, assertOption, labelOf };
