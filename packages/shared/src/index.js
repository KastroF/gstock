/**
 * Ce qui doit être identique sur le serveur, le mobile et le web :
 * statuts, types de commerce, codes d'erreur, normalisation du téléphone.
 * CommonJS, sans dépendance : Metro, Vite et Node le chargent tels quels.
 */

const USER_ROLES = Object.freeze({
  OWNER: "OWNER",
  STAFF: "STAFF",
  ADMIN: "ADMIN",
  SUPER_ADMIN: "SUPER_ADMIN",
});

const USER_STATUS = Object.freeze({
  PENDING: "PENDING",
  ACTIVE: "ACTIVE",
  SUSPENDED: "SUSPENDED",
  REJECTED: "REJECTED",
});

const STRUCTURE_STATUS = Object.freeze({
  PENDING: "PENDING",
  INFO_REQUESTED: "INFO_REQUESTED",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  SUSPENDED: "SUSPENDED",
});

const BUSINESS_TYPES = Object.freeze([
  "EPICERIE",
  "SUPERETTE",
  "BOUTIQUE",
  "RESTAURANT",
  "BAR",
  "SNACK",
  "BOITE_DE_NUIT",
  "AUTRE",
]);

const LANGUAGES = Object.freeze(["fr", "ar"]);

/** Codes d'erreur renvoyés par l'API ; chaque app les traduit (i18n `errors.*`). */
const ERROR_CODES = Object.freeze({
  VALIDATION_FAILED: "VALIDATION_FAILED",
  PHONE_TAKEN: "PHONE_TAKEN",
  INVALID_PHONE: "INVALID_PHONE",
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  UNAUTHENTICATED: "UNAUTHENTICATED",
  TOKEN_EXPIRED: "TOKEN_EXPIRED",
  FORBIDDEN: "FORBIDDEN",
  ACCOUNT_PENDING: "ACCOUNT_PENDING",
  ACCOUNT_SUSPENDED: "ACCOUNT_SUSPENDED",
  ACCOUNT_REJECTED: "ACCOUNT_REJECTED",
  NOT_FOUND: "NOT_FOUND",
  INVALID_TRANSITION: "INVALID_TRANSITION",
  VERSION_CONFLICT: "VERSION_CONFLICT",
  INVALID_AMOUNT: "INVALID_AMOUNT",
  INVALID_QTY: "INVALID_QTY",
  INVALID_MARGIN: "INVALID_MARGIN",
  INVALID_METHOD: "INVALID_METHOD",
  INVALID_ROUNDING: "INVALID_ROUNDING",
  PACKAGING_LOCKED: "PACKAGING_LOCKED",
  STOCK_ALREADY_INITIALIZED: "STOCK_ALREADY_INITIALIZED",
  DUPLICATE_NAME: "DUPLICATE_NAME",
  ALLOCATION_MISMATCH: "ALLOCATION_MISMATCH",
  INSUFFICIENT_STOCK: "INSUFFICIENT_STOCK",
  ALREADY_CANCELLED: "ALREADY_CANCELLED",
  PRODUCT_ARCHIVED: "PRODUCT_ARCHIVED",
  PRICE_REQUIRED: "PRICE_REQUIRED",
  NOT_SELLABLE: "NOT_SELLABLE",
  INVALID_DISCOUNT: "INVALID_DISCOUNT",
  BREAKDOWN_MISMATCH: "BREAKDOWN_MISMATCH",
  INVENTORY_STALE: "INVENTORY_STALE",
  NOTHING_COUNTED: "NOTHING_COUNTED",
  CUSTOMER_REQUIRED: "CUSTOMER_REQUIRED",
  OVERPAYMENT: "OVERPAYMENT",
  TAB_CLOSED: "TAB_CLOSED",
  TAB_EMPTY: "TAB_EMPTY",
  TOO_MANY_REQUESTS: "TOO_MANY_REQUESTS",
  VOICE_UNAVAILABLE: "VOICE_UNAVAILABLE",
  VOICE_QUOTA: "VOICE_QUOTA",
  VOICE_NOT_UNDERSTOOD: "VOICE_NOT_UNDERSTOOD",
  INTERNAL: "INTERNAL",
});

const DEFAULT_COUNTRY_CODE = "241";

/**
 * Numéro au format international, ou null s'il est inexploitable.
 *
 * Gabon (+241) : numérotation à 9 chiffres commençant par 0 (« 077 12 34 56 »).
 * « 077123456 », « +241 077 12 34 56 », « 00241077123456 » et l'ancien
 * « 77 12 34 56 » donnent tous « +241077123456 » : un même numéro ne peut
 * donc pas ouvrir deux comptes en changeant d'écriture.
 * Un numéro avec un autre indicatif (« +237… ») est gardé tel quel.
 */
function normalizePhone(input, countryCode = DEFAULT_COUNTRY_CODE) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  const international = raw.startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("00")) digits = digits.slice(2);

  const cc = countryCode;
  let national = digits;
  if (international) {
    if (digits.startsWith(countryCode)) {
      national = digits.slice(countryCode.length);
    } else {
      // Indicatif étranger : on garde le numéro complet.
      return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
    }
  } else if (digits.startsWith(countryCode) && digits.length >= countryCode.length + 8) {
    national = digits.slice(countryCode.length);
  }

  if (cc === "241") {
    if (national.length === 8 && !national.startsWith("0")) national = `0${national}`;
    if (!/^0\d{8}$/.test(national)) return null;
  } else if (national.length < 6 || national.length > 12) {
    return null;
  }
  return `+${cc}${national}`;
}

const PAYMENT_METHODS = Object.freeze(["CASH", "MOBILE_MONEY", "CARD", "CREDIT"]);
/** Ventilation d'un manque constaté à l'inventaire (R-51). */
const GAP_REASONS = Object.freeze(["ESTIMATED_SALE", "LOSS", "BREAKAGE", "INTERNAL_USE", "OTHER_OUT"]);

module.exports = {
  PAYMENT_METHODS,
  GAP_REASONS,
  ...require("./pricing"),
  ...require("./catalog"),
  USER_ROLES,
  USER_STATUS,
  STRUCTURE_STATUS,
  BUSINESS_TYPES,
  LANGUAGES,
  ERROR_CODES,
  DEFAULT_COUNTRY_CODE,
  normalizePhone,
  i18n: {
    fr: require("./i18n/fr.json"),
    ar: require("./i18n/ar.json"),
  },
};
