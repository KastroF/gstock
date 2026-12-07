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

const ALLOCATION_METHODS = Object.freeze({ BY_VALUE: "BY_VALUE", BY_QUANTITY: "BY_QUANTITY", MANUAL: "MANUAL" });

/**
 * Répartit `total` FCFA entre des lignes, proportionnellement à `weights`,
 * en entiers, par la méthode du plus fort reste : la somme répartie vaut
 * EXACTEMENT le total (aucun franc perdu ni compté deux fois).
 * Poids tous nuls → répartition égale.
 */
function allocate(total, weights) {
  if (!isInt(total) || total < 0) throw new PricingError("INVALID_AMOUNT", "charges");
  const n = weights.length;
  if (!n) return [];
  const sum = weights.reduce((a, w) => a + w, 0);
  const w = sum > 0 ? weights : weights.map(() => 1);
  const ws = sum > 0 ? sum : n;
  const exact = w.map((x) => (total * x) / ws);
  const out = exact.map(Math.floor);
  let rest = total - out.reduce((a, x) => a + x, 0);
  exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)
    .forEach(({ i }) => {
      if (rest > 0) {
        out[i] += 1;
        rest -= 1;
      }
    });
  return out;
}

/**
 * Calcul complet d'un approvisionnement : total des lignes, part des frais
 * de chaque ligne, coût de revient par unité de base.
 * @param {{qty:number, qtyInBase:number, unitPrice:number, manualCharges?:number}[]} lines
 * @param {number[]} charges
 * @param {string} method ALLOCATION_METHODS
 */
function computeSupply(lines, charges = [], method = ALLOCATION_METHODS.BY_VALUE) {
  for (const l of lines) {
    if (!isInt(l.qty) || l.qty <= 0) throw new PricingError("INVALID_QTY", "qty");
    if (!isInt(l.qtyInBase) || l.qtyInBase <= 0) throw new PricingError("INVALID_QTY", "qtyInBase");
    if (!isInt(l.unitPrice) || l.unitPrice < 0) throw new PricingError("INVALID_AMOUNT", "unitPrice");
  }
  for (const c of charges) if (!isInt(c) || c < 0) throw new PricingError("INVALID_AMOUNT", "charges");
  const chargesTotal = charges.reduce((a, c) => a + c, 0);
  const base = lines.map((l) => ({ lineTotal: l.qty * l.unitPrice, qtyBase: l.qty * l.qtyInBase }));
  let alloc;
  if (method === ALLOCATION_METHODS.MANUAL) {
    alloc = lines.map((l) => l.manualCharges ?? 0);
    if (alloc.some((a) => !isInt(a) || a < 0)) throw new PricingError("INVALID_AMOUNT", "manualCharges");
    if (alloc.reduce((a, x) => a + x, 0) !== chargesTotal) throw new PricingError("ALLOCATION_MISMATCH", "manualCharges");
  } else if (method === ALLOCATION_METHODS.BY_QUANTITY) {
    alloc = allocate(chargesTotal, base.map((b) => b.qtyBase));
  } else if (method === ALLOCATION_METHODS.BY_VALUE) {
    alloc = allocate(chargesTotal, base.map((b) => b.lineTotal));
  } else {
    throw new PricingError("INVALID_METHOD", "allocationMethod");
  }
  const out = base.map((b, i) => ({
    ...b,
    allocatedCharges: alloc[i],
    unitCostBase: round4((b.lineTotal + alloc[i]) / b.qtyBase),
  }));
  const goods = base.reduce((a, b) => a + b.lineTotal, 0);
  return { lines: out, totals: { goods, charges: chargesTotal, grand: goods + chargesTotal } };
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
  ALLOCATION_METHODS,
  allocate,
  computeSupply,
};
