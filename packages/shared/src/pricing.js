/**
 * Moteur de prix G-STOCK — fonctions pures, sans dépendance.
 *
 * Partagé : le mobile l'utilise pour afficher le calcul en direct (même hors
 * connexion), le serveur l'utilise pour RECALCULER et enregistrer. Le serveur
 * ne fait jamais confiance à un montant calculé par le téléphone.
 *
 * Conventions :
 *  - montants en FCFA ; les prix affichés et enregistrés sont des entiers ;
 *  - un coût par unité de base peut être fractionnaire (1 000 F / 3 = 333,33 F) :
 *    il est gardé avec 4 décimales et arrondi seulement à l'affichage ;
 *  - quantités en entiers d'unité de base.
 */

const MARGIN_METHODS = Object.freeze({
  /** Taux de marge : prix = coût × (1 + taux). */
  MARKUP_ON_COST: "MARKUP_ON_COST",
  /** Taux de marque : la marge vaut ce % du prix de vente. prix = coût ÷ (1 − taux). */
  MARGIN_ON_PRICE: "MARGIN_ON_PRICE",
  /** Bénéfice fixe par unité vendue : prix = coût + montant. */
  FIXED_PROFIT: "FIXED_PROFIT",
});

const ROUNDINGS = Object.freeze([0, 5, 10, 25, 50, 100]);

const round4 = (n) => Math.round(n * 10000) / 10000;
const isInt = (n) => Number.isInteger(n);

class PricingError extends Error {
  constructor(code, field) {
    super(code);
    this.code = code;
    this.field = field;
  }
}

/**
 * Coût de revient à partir d'un achat.
 * @param {object} p
 * @param {number} p.unitPrice    prix d'achat d'UN conditionnement acheté (ex. 24 000 le carton)
 * @param {number} p.qty          nombre de conditionnements achetés (ex. 1 carton)
 * @param {number} p.qtyInBase    unités de base par conditionnement (ex. 24)
 * @param {number[]} [p.charges]  frais (transport, livraison, déplacement, autres)
 * @returns {{goods:number, charges:number, total:number, qtyBase:number, unitCostBase:number}}
 */
function computeCost({ unitPrice, qty, qtyInBase, charges = [] }) {
  if (!(unitPrice >= 0) || !isInt(unitPrice)) throw new PricingError("INVALID_AMOUNT", "unitPrice");
  if (!(qty > 0) || !isInt(qty)) throw new PricingError("INVALID_QTY", "qty");
  if (!(qtyInBase > 0) || !isInt(qtyInBase)) throw new PricingError("INVALID_QTY", "qtyInBase");
  for (const c of charges) {
    if (!(c >= 0) || !isInt(c)) throw new PricingError("INVALID_AMOUNT", "charges");
  }
  const goods = unitPrice * qty;
  const chargesTotal = charges.reduce((a, c) => a + c, 0);
  const total = goods + chargesTotal;
  const qtyBase = qty * qtyInBase;
  return { goods, charges: chargesTotal, total, qtyBase, unitCostBase: round4(total / qtyBase) };
}

function applyRounding(raw, rounding) {
  if (!rounding) return Math.round(raw);
  // Arrondi au palier SUPÉRIEUR : on ne vend jamais sous le prix calculé.
  // Le petit epsilon évite 1 350,0000001 → 1 375.
  return Math.ceil(raw / rounding - 1e-9) * rounding;
}

/**
 * Prix de vente suggéré pour un conditionnement de vente.
 * @param {object} p
 * @param {number} p.unitCostBase  coût de revient par unité de base
 * @param {number} [p.qtyInBase=1] unités de base du conditionnement vendu
 * @param {string} p.method        MARGIN_METHODS
 * @param {number} p.value         taux en % (MARKUP/MARGIN) ou montant par unité de base (FIXED)
 * @param {number} [p.rounding=0]  palier d'arrondi en FCFA
 */
function suggestPrice({ unitCostBase, qtyInBase = 1, method, value, rounding = 0 }) {
  if (!(unitCostBase >= 0)) throw new PricingError("INVALID_AMOUNT", "unitCostBase");
  if (!(qtyInBase > 0) || !isInt(qtyInBase)) throw new PricingError("INVALID_QTY", "qtyInBase");
  if (!(value >= 0)) throw new PricingError("INVALID_MARGIN", "value");
  if (!ROUNDINGS.includes(rounding)) throw new PricingError("INVALID_ROUNDING", "rounding");

  const cost = unitCostBase * qtyInBase;
  let raw;
  switch (method) {
    case MARGIN_METHODS.MARKUP_ON_COST:
      raw = cost * (1 + value / 100);
      break;
    case MARGIN_METHODS.MARGIN_ON_PRICE:
      if (value >= 100) throw new PricingError("INVALID_MARGIN", "value");
      raw = cost / (1 - value / 100);
      break;
    case MARGIN_METHODS.FIXED_PROFIT:
      if (!isInt(value)) throw new PricingError("INVALID_MARGIN", "value");
      raw = cost + value * qtyInBase;
      break;
    default:
      throw new PricingError("INVALID_METHOD", "method");
  }
  raw = round4(raw);
  const price = applyRounding(raw, rounding);
  return {
    cost: round4(cost),
    raw,
    price,
    rounded: price !== Math.round(raw),
    ...describePrice(cost, price),
  };
}

/**
 * Ce que rapporte un prix donné (celui choisi par le commerçant).
 * markupRate = marge / coût (taux de marge) ; marginRate = marge / prix (taux de marque).
 */
function describePrice(cost, price) {
  const margin = round4(price - cost);
  return {
    margin,
    markupRate: cost > 0 ? round4((margin / cost) * 100) : null,
    marginRate: price > 0 ? round4((margin / price) * 100) : null,
    belowCost: price < cost,
  };
}

/**
 * Nouveau coût moyen unitaire pondéré (CMUP) après une entrée en stock.
 * Si le stock était à zéro (ou négatif par erreur), le coût de l'entrée s'impose.
 */
function weightedAverageCost({ stockQty, stockCost, inQty, inCost }) {
  if (!(inQty > 0)) return stockCost;
  if (!(stockQty > 0)) return round4(inCost);
  return round4((stockQty * stockCost + inQty * inCost) / (stockQty + inQty));
}

/** Montant FCFA lisible : « 1 350 F ». Espaces fines insécables entre milliers. */
function formatXaf(n, { symbol = "F" } = {}) {
  const v = Math.round(Number(n) || 0);
  const s = Math.abs(v)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${v < 0 ? "−" : ""}${s} ${symbol}`.trim();
}

module.exports = {
  MARGIN_METHODS,
  ROUNDINGS,
  PricingError,
  computeCost,
  suggestPrice,
  describePrice,
  applyRounding,
  weightedAverageCost,
  formatXaf,
};
