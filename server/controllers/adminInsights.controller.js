// Summary numbers (KPI strips) shown at the top of every admin module.
//   GET /api/admin/insights/:key   key = users | businesses | categories | listings | reviews | enquiries | ads | subscriptions
// Every answer has the same shape: { kpis: { ... }, series: [ { label, value } ... last 14 days ], ... extras }.
const User = require("../models/User");
const Business = require("../models/Business");
const Category = require("../models/Category");
const Review = require("../models/Review");
const Enquiry = require("../models/Enquiry");
const Advertisement = require("../models/Advertisement");
const Subscription = require("../models/Subscription");

const DAY = 24 * 3600 * 1000;
const TZ = "Asia/Kolkata";
const IST = 330 * 60 * 1000;
const ymd = (d) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
const startOfTodayIST = () => new Date(new Date(ymd(new Date()) + "T00:00:00+05:30"));
const monthStart = (offset = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + offset, 1); };
const pct = (cur, prev) => (prev === 0 ? (cur === 0 ? 0 : null) : Math.round(((cur - prev) / prev) * 1000) / 10);
const round1 = (n) => Math.round(n * 10) / 10;

// last N days (IST), one value per day, for sparklines
async function daily(Model, match = {}, days = 14, valueExpr = 1, field = "createdAt") {
  const from = new Date(startOfTodayIST().getTime() - (days - 1) * DAY);
  const rows = await Model.aggregate([
    { $match: { [field]: { $gte: from }, ...match } },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: `$${field}`, timezone: TZ } }, v: { $sum: valueExpr } } },
  ]);
  const map = new Map(rows.map((r) => [r._id, r.v]));
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = ymd(new Date(Date.now() - i * DAY));
    out.push({ label: key, value: map.get(key) || 0 });
  }
  return out;
}

const builders = {
  // small counters shown next to sidebar links
  async badges() {
    const now = new Date();
    const [listings, reviews, reported, enquiries, expiring] = await Promise.all([
      Business.countDocuments({ status: "pending" }),
      Review.countDocuments({ status: "pending" }),
      Review.countDocuments({ status: { $ne: "removed" }, reportCount: { $gt: 0 } }),
      Enquiry.countDocuments({ status: "new", isSpam: { $ne: true } }),
      Subscription.countDocuments({ status: "active", endDate: { $gte: now, $lte: new Date(now.getTime() + 7 * DAY) } }),
    ]);
    return { listings, reviews: reviews + reported, enquiries, subscriptions: expiring };
  },

  async users() {
    const now = new Date();
    const [byRole, blocked, thisMonth, lastMonth, today, series] = await Promise.all([
      User.aggregate([{ $group: { _id: "$role", n: { $sum: 1 } } }]),
      User.countDocuments({ isBlocked: true }),
      User.countDocuments({ createdAt: { $gte: monthStart(0) } }),
      User.countDocuments({ createdAt: { $gte: monthStart(-1), $lt: monthStart(0) } }),
      User.countDocuments({ createdAt: { $gte: startOfTodayIST() } }),
      daily(User),
    ]);
    const roles = { customer: 0, business: 0, staff: 0, admin: 0 };
    byRole.forEach((r) => { if (r._id in roles) roles[r._id] = r.n; });
    const total = Object.values(roles).reduce((a, b) => a + b, 0);
    return { kpis: { total, ...roles, blocked, active: total - blocked, newToday: today, newThisMonth: thisMonth, newLastMonth: lastMonth, changePct: pct(thisMonth, lastMonth) }, series, asOf: now };
  },

  async businesses() {
    const [byStatus, verified, featured, thisMonth, lastMonth, today, rating, noPhoto, series] = await Promise.all([
      Business.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
      Business.countDocuments({ status: "approved", isVerified: true }),
      Business.countDocuments({ status: "approved", isFeatured: true }),
      Business.countDocuments({ createdAt: { $gte: monthStart(0) } }),
      Business.countDocuments({ createdAt: { $gte: monthStart(-1), $lt: monthStart(0) } }),
      Business.countDocuments({ createdAt: { $gte: startOfTodayIST() } }),
      Business.aggregate([{ $match: { status: "approved", reviewCount: { $gt: 0 } } }, { $group: { _id: null, avg: { $avg: "$averageRating" }, n: { $sum: 1 } } }]),
      Business.countDocuments({ status: "approved", $or: [{ photos: { $exists: false } }, { photos: { $size: 0 } }] }),
      daily(Business),
    ]);
    const s = { pending: 0, approved: 0, rejected: 0, suspended: 0 };
    byStatus.forEach((r) => { if (r._id in s) s[r._id] = r.n; });
    const total = Object.values(s).reduce((a, b) => a + b, 0);
    return { kpis: { total, ...s, verified, featured, verifiedPct: s.approved ? Math.round((verified / s.approved) * 100) : 0, newToday: today, newThisMonth: thisMonth, newLastMonth: lastMonth, changePct: pct(thisMonth, lastMonth), avgRating: rating[0] ? round1(rating[0].avg) : 0, rated: rating[0]?.n || 0, noPhotos: noPhoto }, series };
  },

  async categories() {
    const [parents, subs, inactive, perCat] = await Promise.all([
      Category.countDocuments({ parent: null }),
      Category.countDocuments({ parent: { $ne: null } }),
      Category.countDocuments({ isActive: false }),
      Business.aggregate([{ $match: { status: "approved" } }, { $group: { _id: "$category", n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    ]);
    const top = perCat[0];
    const used = perCat.filter((c) => c._id).length;
    const empty = await Category.countDocuments({ parent: null, isActive: true, name: { $nin: perCat.map((c) => c._id).filter(Boolean) } });
    return {
      kpis: { parents, subs, total: parents + subs, inactive, active: parents + subs - inactive, usedCategories: used, emptyCategories: empty, topName: top?._id || "—", topCount: top?.n || 0 },
      top: perCat.filter((c) => c._id).slice(0, 6).map((c) => ({ name: c._id, count: c.n })),
      series: [],
    };
  },

  async listings() {
    const now = Date.now();
    const [pending, oldest, thisMonthApproved, thisMonthRejected, overdue, reviewed, series] = await Promise.all([
      Business.countDocuments({ status: "pending" }),
      Business.findOne({ status: "pending" }).sort({ createdAt: 1 }).select("createdAt"),
      Business.countDocuments({ status: "approved", reviewedAt: { $gte: monthStart(0) } }),
      Business.countDocuments({ status: "rejected", reviewedAt: { $gte: monthStart(0) } }),
      Business.countDocuments({ status: "pending", createdAt: { $lte: new Date(now - 3 * DAY) } }),
      Business.aggregate([
        { $match: { reviewedAt: { $ne: null }, status: { $in: ["approved", "rejected"] }, createdAt: { $gte: monthStart(-2) } } },
        { $project: { hours: { $divide: [{ $subtract: ["$reviewedAt", "$createdAt"] }, 3600000] } } },
        { $group: { _id: null, avg: { $avg: "$hours" }, n: { $sum: 1 } } },
      ]),
      daily(Business, { status: "pending" }),
    ]);
    const decided = thisMonthApproved + thisMonthRejected;
    return {
      kpis: {
        pending, overdue, oldestDays: oldest ? Math.floor((now - oldest.createdAt) / DAY) : 0,
        approvedThisMonth: thisMonthApproved, rejectedThisMonth: thisMonthRejected,
        approvalRate: decided ? Math.round((thisMonthApproved / decided) * 100) : null,
        avgReviewHours: reviewed[0] ? round1(reviewed[0].avg) : null,
      },
      series,
    };
  },

  async reviews() {
    const [byStatus, dist, reported, last7, prev7, series] = await Promise.all([
      Review.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
      Review.aggregate([{ $match: { status: "approved" } }, { $group: { _id: "$rating", n: { $sum: 1 } } }]),
      Review.countDocuments({ status: { $ne: "removed" }, reportCount: { $gt: 0 } }),
      Review.countDocuments({ createdAt: { $gte: new Date(Date.now() - 7 * DAY) } }),
      Review.countDocuments({ createdAt: { $gte: new Date(Date.now() - 14 * DAY), $lt: new Date(Date.now() - 7 * DAY) } }),
      daily(Review),
    ]);
    const s = { pending: 0, approved: 0, removed: 0 };
    byStatus.forEach((r) => { if (r._id in s) s[r._id] = r.n; });
    const d = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    dist.forEach((r) => { d[r._id] = r.n; });
    const n = Object.values(d).reduce((a, b) => a + b, 0);
    const avg = n ? Object.entries(d).reduce((a, [k, v]) => a + Number(k) * v, 0) / n : 0;
    const positive = d[4] + d[5];
    return { kpis: { total: s.pending + s.approved + s.removed, ...s, reported, average: Math.round(avg * 100) / 100, positivePct: n ? Math.round((positive / n) * 100) : 0, last7, changePct: pct(last7, prev7) }, distribution: d, series };
  },

  async enquiries() {
    const [byStatus, spam, today, week, prevWeek, answered, series] = await Promise.all([
      Enquiry.aggregate([{ $match: { isSpam: { $ne: true } } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
      Enquiry.countDocuments({ isSpam: true }),
      Enquiry.countDocuments({ isSpam: { $ne: true }, createdAt: { $gte: startOfTodayIST() } }),
      Enquiry.countDocuments({ isSpam: { $ne: true }, createdAt: { $gte: new Date(Date.now() - 7 * DAY) } }),
      Enquiry.countDocuments({ isSpam: { $ne: true }, createdAt: { $gte: new Date(Date.now() - 14 * DAY), $lt: new Date(Date.now() - 7 * DAY) } }),
      Enquiry.countDocuments({ isSpam: { $ne: true }, status: { $in: ["contacted", "closed"] } }),
      daily(Enquiry, { isSpam: { $ne: true } }),
    ]);
    const s = { new: 0, contacted: 0, closed: 0 };
    byStatus.forEach((r) => { if (r._id in s) s[r._id] = r.n; });
    const total = s.new + s.contacted + s.closed;
    return { kpis: { total, ...s, spam, today, week, changePct: pct(week, prevWeek), responseRate: total ? Math.round((answered / total) * 100) : null }, series };
  },

  async ads() {
    const now = new Date();
    const live = { isActive: true, startDate: { $lte: now }, endDate: { $gte: now } };
    const [sums, liveN, scheduled, paused, expired, best] = await Promise.all([
      Advertisement.aggregate([{ $group: { _id: null, imp: { $sum: "$impressions" }, clicks: { $sum: "$clicks" }, n: { $sum: 1 } } }]),
      Advertisement.countDocuments(live),
      Advertisement.countDocuments({ isActive: true, startDate: { $gt: now } }),
      Advertisement.countDocuments({ isActive: false, endDate: { $gte: now } }),
      Advertisement.countDocuments({ endDate: { $lt: now } }),
      Advertisement.aggregate([{ $match: { impressions: { $gt: 100 } } }, { $project: { title: 1, ctr: { $multiply: [{ $divide: ["$clicks", "$impressions"] }, 100] } } }, { $sort: { ctr: -1 } }, { $limit: 1 }]),
    ]);
    const t = sums[0] || { imp: 0, clicks: 0, n: 0 };
    return { kpis: { total: t.n, live: liveN, scheduled, paused, expired, impressions: t.imp, clicks: t.clicks, ctr: t.imp ? Math.round((t.clicks / t.imp) * 10000) / 100 : 0, bestTitle: best[0]?.title || "—", bestCtr: best[0] ? Math.round(best[0].ctr * 100) / 100 : 0, endingSoon: await Advertisement.countDocuments({ ...live, endDate: { $lte: new Date(Date.now() + 7 * DAY) } }) }, series: [] };
  },

  async subscriptions() {
    const now = new Date();
    const act = { status: "active", endDate: { $gte: now } };
    const [revThis, revLast, activeRows, expiring7, expiring30, expiredLapsed, byPlan, series] = await Promise.all([
      Subscription.aggregate([{ $match: { status: "active", createdAt: { $gte: monthStart(0) } } }, { $group: { _id: null, t: { $sum: "$amount" }, n: { $sum: 1 } } }]),
      Subscription.aggregate([{ $match: { status: "active", createdAt: { $gte: monthStart(-1), $lt: monthStart(0) } } }, { $group: { _id: null, t: { $sum: "$amount" } } }]),
      Subscription.aggregate([{ $match: act }, { $group: { _id: null, n: { $sum: 1 }, mrr: { $sum: { $multiply: [{ $divide: ["$amount", "$durationDays"] }, 30] } } } }]),
      Subscription.countDocuments({ ...act, endDate: { $gte: now, $lte: new Date(now.getTime() + 7 * DAY) } }),
      Subscription.countDocuments({ ...act, endDate: { $gte: now, $lte: new Date(now.getTime() + 30 * DAY) } }),
      Subscription.countDocuments({ status: "active", endDate: { $lt: now, $gte: new Date(now.getTime() - 30 * DAY) } }),
      Subscription.aggregate([{ $match: act }, { $group: { _id: "$planName", n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
      daily(Subscription, { status: "active" }, 14, "$amount"),
    ]);
    const a = activeRows[0] || { n: 0, mrr: 0 };
    const cur = revThis[0]?.t || 0, prev = revLast[0]?.t || 0;
    const activeBiz = await Subscription.distinct("business", act);
    const approved = await Business.countDocuments({ status: "approved" });
    return {
      kpis: {
        active: a.n, mrr: Math.round(a.mrr), arr: Math.round(a.mrr * 12), revenueThisMonth: cur, revenueLastMonth: prev, changePct: pct(cur, prev), salesThisMonth: revThis[0]?.n || 0,
        expiring7, expiring30, lapsed30: expiredLapsed, paidBusinesses: activeBiz.length, adoptionPct: approved ? Math.round((activeBiz.length / approved) * 100) : 0,
        topPlan: byPlan[0]?._id || "—",
      },
      byPlan: byPlan.map((p) => ({ name: p._id, count: p.n })),
      series,
    };
  },
};

exports.getInsights = async (req, res) => {
  const build = builders[req.params.key];
  if (!build) return res.status(404).json({ message: "Unknown insight" });
  try {
    res.json(await build());
  } catch (err) {
    console.error("insights", req.params.key, err);
    res.status(500).json({ message: "Could not load the summary" });
  }
};
