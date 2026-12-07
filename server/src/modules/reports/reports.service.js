const Sale = require("../../models/Sale.model");
const Expense = require("../../models/Expense.model");
const StockMovement = require("../../models/StockMovement.model");
const Product = require("../../models/Product.model");
const Customer = require("../../models/Customer.model");
const StockGap = require("../../models/StockGap.model");

const round = (n) => Math.round(n || 0);
const LOSS_TYPES = ["LOSS", "BREAKAGE", "INTERNAL_USE", "OTHER_OUT"];

/** Chiffres d'une période — toutes les sommes sont calculées ici, jamais sur le téléphone. */
async function figures(structureId, from, to) {
  const [sales] = await Sale.aggregate([
    { $match: { structureId, status: "COMPLETED", date: { $gte: from, $lt: to } } },
    {
      $group: {
        _id: null,
        count: { $sum: { $cond: [{ $eq: ["$source", "REALTIME"] }, 1, 0] } },
        revenue: { $sum: { $cond: [{ $eq: ["$source", "REALTIME"] }, "$total", 0] } },
        estimatedRevenue: { $sum: { $cond: [{ $eq: ["$source", "INVENTORY_ESTIMATE"] }, "$total", 0] } },
        cogs: { $sum: "$cogs" },
        discount: { $sum: "$discount" },
        creditSales: { $sum: { $ifNull: ["$payment.credited", 0] } },
      },
    },
  ]);
  const [exp] = await Expense.aggregate([
    { $match: { structureId, status: "ACTIVE", date: { $gte: from, $lt: to } } },
    { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  const [loss] = await StockMovement.aggregate([
    { $match: { structureId, type: { $in: LOSS_TYPES }, at: { $gte: from, $lt: to } } },
    { $group: { _id: null, value: { $sum: { $multiply: [{ $abs: "$qtyBase" }, "$unitCostBase"] } } } },
  ]);
  const s = sales || { count: 0, revenue: 0, estimatedRevenue: 0, cogs: 0, discount: 0, creditSales: 0 };
  const grossMargin = round(s.revenue + s.estimatedRevenue - s.cogs);
  const expenses = exp?.total || 0;
  const losses = round(loss?.value);
  return {
    count: s.count,
    revenue: s.revenue,
    estimatedRevenue: s.estimatedRevenue,
    cogs: round(s.cogs),
    grossMargin,
    discount: s.discount,
    creditSales: s.creditSales,
    expenses,
    expensesCount: exp?.count || 0,
    losses,
    // Résultat estimé = marge brute − dépenses − pertes/casse/consommation (au coût).
    result: grossMargin - expenses - losses,
  };
}

/**
 * Tableau de bord d'une période : chiffres, comparaison avec la période
 * précédente de même durée, évolution jour par jour, meilleurs produits,
 * dépenses par catégorie, état du stock, dettes clients.
 */
async function dashboard(structureId, { from, to, tz }) {
  const span = to.getTime() - from.getTime();
  const prevFrom = new Date(from.getTime() - span);
  const [current, previous] = await Promise.all([figures(structureId, from, to), figures(structureId, prevFrom, from)]);

  const day = (field) => ({ $dateToString: { format: "%Y-%m-%d", date: field, timezone: tz } });
  const [salesByDay, expensesByDay, top, byCategory, byPayment] = await Promise.all([
    Sale.aggregate([
      { $match: { structureId, status: "COMPLETED", date: { $gte: from, $lt: to } } },
      { $group: { _id: day("$date"), revenue: { $sum: "$total" }, cogs: { $sum: "$cogs" }, count: { $sum: 1 } } },
    ]),
    Expense.aggregate([
      { $match: { structureId, status: "ACTIVE", date: { $gte: from, $lt: to } } },
      { $group: { _id: day("$date"), expenses: { $sum: "$amount" } } },
    ]),
    Sale.aggregate([
      { $match: { structureId, status: "COMPLETED", date: { $gte: from, $lt: to } } },
      { $unwind: "$lines" },
      {
        $group: {
          _id: "$lines.productId",
          name: { $first: "$lines.productName" },
          qtyBase: { $sum: "$lines.qtyBase" },
          revenue: { $sum: "$lines.lineTotal" },
          cogs: { $sum: "$lines.cogs" },
        },
      },
      { $sort: { revenue: -1 } },
      { $limit: 8 },
    ]),
    Expense.aggregate([
      { $match: { structureId, status: "ACTIVE", date: { $gte: from, $lt: to } } },
      { $group: { _id: "$categoryCode", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
      { $sort: { amount: -1 } },
    ]),
    Sale.aggregate([
      { $match: { structureId, status: "COMPLETED", source: "REALTIME", date: { $gte: from, $lt: to } } },
      { $group: { _id: "$payment.method", amount: { $sum: "$total" }, count: { $sum: 1 } } },
    ]),
  ]);

  // Série continue jour par jour (les jours sans activité valent 0).
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const days = [];
  for (let t = from.getTime(); t < to.getTime() && days.length < 92; t += 86400000) {
    const k = fmt.format(new Date(t));
    if (!days.includes(k)) days.push(k);
  }
  const sMap = new Map(salesByDay.map((d) => [d._id, d]));
  const eMap = new Map(expensesByDay.map((d) => [d._id, d.expenses]));
  const series = days.map((d) => {
    const s = sMap.get(d) || { revenue: 0, cogs: 0, count: 0 };
    return { day: d, revenue: s.revenue, margin: round(s.revenue - s.cogs), expenses: eMap.get(d) || 0, count: s.count };
  });

  const products = await Product.find({ structureId, active: true }).select("name stock baseUnit");
  const toRestock = products
    .filter((p) => p.stock.initialized && p.stock.qtyBase <= p.stock.lowStockThreshold)
    .sort((a, b) => a.stock.qtyBase - b.stock.qtyBase)
    .slice(0, 20)
    .map((p) => ({ productId: p._id, name: p.name, qtyBase: p.stock.qtyBase, baseUnit: p.baseUnit.label, threshold: p.stock.lowStockThreshold }));
  const [recv] = await Customer.aggregate([
    { $match: { structureId, balance: { $gt: 0 } } },
    { $group: { _id: null, total: { $sum: "$balance" }, debtors: { $sum: 1 } } },
  ]);

  const change = (a, b) => (b ? Math.round(((a - b) / Math.abs(b)) * 1000) / 10 : null);
  return {
    period: { from, to, tz },
    current,
    previous,
    changes: { revenue: change(current.revenue, previous.revenue), result: change(current.result, previous.result), grossMargin: change(current.grossMargin, previous.grossMargin) },
    series,
    topProducts: top.map((x) => ({ productId: x._id, name: x.name, qtyBase: x.qtyBase, revenue: x.revenue, margin: round(x.revenue - x.cogs) })),
    expensesByCategory: byCategory.map((x) => ({ categoryCode: x._id, amount: x.amount, count: x.count })),
    byPayment: Object.fromEntries(byPayment.map((b) => [b._id, { amount: b.amount, count: b.count }])),
    stock: {
      // Même arrondi que la fiche produit (par produit), pour que les totaux se recoupent au franc près.
      value: products.reduce((a, p) => a + round(p.stock.qtyBase * (p.stock.avgCostBase || 0)), 0),
      products: products.length,
      outOfStock: products.filter((p) => p.stock.initialized && p.stock.qtyBase === 0).length,
      lowStock: toRestock.length,
      toRestock,
    },
    receivables: { total: recv?.total || 0, debtors: recv?.debtors || 0 },
    openGaps: await StockGap.countDocuments({ structureId, status: "OPEN" }),
  };
}

module.exports = { figures, dashboard };
