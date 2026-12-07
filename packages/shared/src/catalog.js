/**
 * Valeurs proposées par défaut. Ce sont des listes OUVERTES : le commerçant
 * ajoute les siennes (« Autre » → saisie libre), qui deviennent réutilisables.
 * Les libellés sont traduits par les apps via i18n (`catalog.<KIND>.<code>`).
 */
const CATALOG_KINDS = Object.freeze(["NATURE", "PRESENTATION", "UNIT", "EXPENSE_CATEGORY"]);

const DEFAULT_CATALOG = Object.freeze({
  NATURE: ["POUDRE", "LIQUIDE", "SOLIDE", "GRANULE"],
  PRESENTATION: ["SACHET", "BOITE", "CARTON", "BOUTEILLE", "BIDON", "PAQUET", "SAC", "CASIER", "PIECE"],
  // Unités de base : le stock est compté en entiers de cette unité.
  UNIT: ["PIECE", "BOITE", "BOUTEILLE", "SACHET", "CANETTE", "VERRE", "KG", "G", "L", "CL"],
  // Dépenses générales. Les frais d'achat n'y vont PAS : ils sont dans l'approvisionnement (R-12).
  EXPENSE_CATEGORY: ["LOYER", "ELECTRICITE", "EAU", "SALAIRES", "TELEPHONE", "TAXES", "ENTRETIEN", "TRANSPORT_DIVERS", "AUTRE"],
});

/** Code stable à partir d'un libellé libre : « Pot en verre » → « POT_EN_VERRE ». */
function toCode(label) {
  return String(label || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9؀-ۿ]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

/**
 * Frais d'achat : deux catégories seulement (transport, livraison et
 * déplacement se recoupent trop pour un commerçant). Ils sont portés par
 * l'approvisionnement et répartis entre ses lignes.
 */
const CHARGE_TYPES = Object.freeze(["TRANSPORT", "AUTRE"]);

module.exports = { CATALOG_KINDS, DEFAULT_CATALOG, toCode, CHARGE_TYPES };
