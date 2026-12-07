const Structure = require("../../models/Structure.model");
const User = require("../../models/User.model");
const Sale = require("../../models/Sale.model");
const Product = require("../../models/Product.model");
const { STRUCTURE_STATUS: S } = require("@gstock/shared");

/**
 * Statistiques de la plateforme. L'admin voit l'activité (qui utilise
 * l'app, combien de ventes) ; les chiffres détaillés restent chez le commerçant.
 */
async function stats({ from, to, tz }) {
  const span = to - from;
  const prevFrom = new Date(from.getTime() - span);
  const day = (f) => ({ $dateToString: { format: "%Y-%m-%d", date: f, timezone: tz } });
  const realtime = { status: "COMPLETED", source: "REALTIME" };

  const activity = (a, b) =>
    Sale.aggregate([
      { $match: { ...realtime, date: { $gte: a, $lt: b } } },
      { $group: { _id: "$structureId", sales: { $sum: 1 }, volume: { $sum: "$total" } } },
      { $group: { _id: null, active: { $sum: 1 }, sales: { $sum: "$sales" }, volume: { $sum: "$volume" } } },
    ]).then(([r]) => ({ activeMerchants: r?.active || 0, sales: r?.sales || 0, volume: r?.volume || 0 }));

  const statusRows = await Structure.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
  const byStatus = Object.fromEntries(Object.values(S).map((k) => [k, 0]));
  for (const r of statusRows) byStatus[r._id] = r.n;

  const [current, previous, signups, prevSignups, salesByDay, signupsByDay, activeByDay, byType, byCity, top, products] = await Promise.all([
    activity(from, to),
    activity(prevFrom, from),
    Structure.countDocuments({ createdAt: { $gte: from, $lt: to } }),
    Structure.countDocuments({ createdAt: { $gte: prevFrom, $lt: from } }),
    Sale.aggregate([{ $match: { ...realtime, date: { $gte: from, $lt: to } } }, { $group: { _id: day("$date"), sales: { $sum: 1 }, volume: { $sum: "$total" } } }]),
    Structure.aggregate([{ $match: { createdAt: { $gte: from, $lt: to } } }, { $group: { _id: day("$createdAt"), n: { $sum: 1 } } }]),
    Sale.aggregate([
      { $match: { ...realtime, date: { $gte: from, $lt: to } } },
      { $group: { _id: { d: day("$date"), s: "$structureId" } } },
      { $group: { _id: "$_id.d", n: { $sum: 1 } } },
    ]),
    Structure.aggregate([{ $match: { status: S.APPROVED } }, { $group: { _id: { t: "$businessType", o: "$businessTypeOther" }, n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    Structure.aggregate([{ $match: { status: S.APPROVED } }, { $group: { _id: { $toUpper: { $trim: { input: "$city" } } }, n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 10 }]),
    Sale.aggregate([
      { $match: { ...realtime, date: { $gte: from, $lt: to } } },
      { $group: { _id: "$structureId", sales: { $sum: 1 }, lastSaleAt: { $max: "$date" } } },
      { $sort: { sales: -1 } },
      { $limit: 10 },
      { $lookup: { from: "structures", localField: "_id", foreignField: "_id", as: "s" } },
      { $unwind: "$s" },
      { $project: { _id: 0, structureId: "$_id", name: "$s.name", city: "$s.city", businessType: "$s.businessType", sales: 1, lastSaleAt: 1 } },
    ]),
    Product.countDocuments({ active: true }),
  ]);

  // Commerces validés sans aucune vente depuis 14 jours : à relancer.
  const since = new Date(Date.now() - 14 * 86400000);
  const recentlyActive = await Sale.distinct("structureId", { ...realtime, date: { $gte: since } });
  const dormant = await Structure.find({ status: S.APPROVED, _id: { $nin: recentlyActive } })
    .sort({ createdAt: 1 })
    .limit(20)
    .select("name city businessType createdAt")
    .lean();
  const dormantCount = await Structure.countDocuments({ status: S.APPROVED, _id: { $nin: recentlyActive } });

  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const days = [];
  for (let t = from.getTime(); t < to.getTime() && days.length < 92; t += 86400000) {
    const k = fmt.format(new Date(t));
    if (!days.includes(k)) days.push(k);
  }
  const m = (rows, f) => new Map(rows.map((r) => [r._id, f(r)]));
  const sMap = m(salesByDay, (r) => r);
  const uMap = m(signupsByDay, (r) => r.n);
  const aMap = m(activeByDay, (r) => r.n);

  const change = (a, b) => (b ? Math.round(((a - b) / Math.abs(b)) * 1000) / 10 : null);
  return {
    period: { from, to, tz },
    structures: { byStatus, total: statusRows.reduce((a, r) => a + r.n, 0) },
    users: await User.countDocuments({ role: { $in: ["OWNER", "STAFF"] } }),
    products,
    current: { ...current, signups },
    previous: { ...previous, signups: prevSignups },
    changes: { activeMerchants: change(current.activeMerchants, previous.activeMerchants), sales: change(current.sales, previous.sales), signups: change(signups, prevSignups) },
    series: days.map((d) => ({ day: d, sales: sMap.get(d)?.sales || 0, volume: sMap.get(d)?.volume || 0, signups: uMap.get(d) || 0, activeMerchants: aMap.get(d) || 0 })),
    byBusinessType: byType.map((r) => ({ businessType: r._id.t, other: r._id.t === "AUTRE" ? r._id.o || null : null, n: r.n })),
    byCity: byCity.map((r) => ({ city: r._id, n: r.n })),
    topActive: top,
    dormant: { count: dormantCount, items: dormant },
  };
}

/** Activité d'un commerce, pour sa fiche admin. */
async function structureActivity(structureId) {
  const since = new Date(Date.now() - 30 * 86400000);
  const [products, [agg], last] = await Promise.all([
    Product.countDocuments({ structureId, active: true }),
    Sale.aggregate([{ $match: { structureId, status: "COMPLETED", source: "REALTIME", date: { $gte: since } } }, { $group: { _id: null, sales: { $sum: 1 } } }]),
    Sale.findOne({ structureId, source: "REALTIME" }).sort({ date: -1 }).select("date"),
  ]);
  return { products, sales30d: agg?.sales || 0, lastSaleAt: last?.date || null };
}

module.exports = { stats, structureActivity };
