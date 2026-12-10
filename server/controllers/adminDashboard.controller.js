// Admin dashboard analytics. One endpoint returns everything the dashboard needs.
//   GET /api/admin/dashboard?range=7|30|90   (range = days of traffic analytics, default 30)
const User = require("../models/User");
const Business = require("../models/Business");
const Enquiry = require("../models/Enquiry");
const Review = require("../models/Review");
const Subscription = require("../models/Subscription");
const Advertisement = require("../models/Advertisement");
const BusinessStat = require("../models/BusinessStat");

const DAY = 24 * 3600 * 1000;
const IST = 330 * 60 * 1000;
const ymd = (d) => new Date(d.getTime() + IST).toISOString().slice(0, 10);       // Indian calendar day, YYYY-MM-DD
const shortDay = (s) => new Date(`${s}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

const startOfMonth = (offset = 0) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + offset, 1);
};

// Last 6 months list, e.g. [{ y: 2026, m: 6 }, ...]
const lastSixMonths = () => {
  const out = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({ y: d.getFullYear(), m: d.getMonth() + 1 });
  }
  return out;
};

const sixMonthsAgo = () => {
  const since = new Date();
  since.setMonth(since.getMonth() - 5, 1);
  since.setHours(0, 0, 0, 0);
  return since;
};

const monthly = async (Model, match, valueExpr) => {
  const rows = await Model.aggregate([
    { $match: { createdAt: { $gte: sixMonthsAgo() }, ...match } },
    { $group: { _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } }, value: { $sum: valueExpr } } },
  ]);
  return lastSixMonths().map(({ y, m }) => {
    const hit = rows.find((r) => r._id.y === y && r._id.m === m);
    return { label: new Date(y, m - 1).toLocaleString("en-IN", { month: "short" }), value: hit ? hit.value : 0 };
  });
};
const monthlyCounts = (Model, match = {}) => monthly(Model, match, 1);
const monthlySums = (Model, field, match = {}) => monthly(Model, match, `$${field}`);

const sumRow = (rows) => rows.reduce((a, r) => ({
  views: a.views + r.views, phone: a.phone + r.phone, whatsapp: a.whatsapp + r.whatsapp, enquiries: a.enquiries + r.enquiries,
}), { views: 0, phone: 0, whatsapp: 0, enquiries: 0 });

// Traffic for the chosen range + the same-length period before it (for "vs previous" arrows)
async function trafficFor(range) {
  const today = new Date();
  const days = [];
  for (let i = range - 1; i >= 0; i--) days.push(ymd(new Date(today.getTime() - i * DAY)));
  const prevFrom = ymd(new Date(today.getTime() - (range * 2 - 1) * DAY));

  const rows = await BusinessStat.aggregate([
    { $match: { day: { $gte: prevFrom, $lte: days[days.length - 1] } } },
    { $group: { _id: "$day", views: { $sum: "$views" }, phone: { $sum: "$phoneViews" }, whatsapp: { $sum: "$whatsapp" }, enquiries: { $sum: "$enquiries" } } },
  ]);
  const byDay = new Map(rows.map((r) => [r._id, r]));
  const blank = { views: 0, phone: 0, whatsapp: 0, enquiries: 0 };

  const series = days.map((d) => {
    const r = byDay.get(d) || blank;
    return { date: d, label: shortDay(d), views: r.views, phone: r.phone, whatsapp: r.whatsapp, enquiries: r.enquiries, leads: r.phone + r.whatsapp + r.enquiries };
  });
  const prevRows = rows.filter((r) => r._id < days[0]);
  const totals = sumRow(series);
  const previous = sumRow(prevRows.map((r) => ({ views: r.views, phone: r.phone, whatsapp: r.whatsapp, enquiries: r.enquiries })));
  const withLeads = (t) => ({ ...t, leads: t.phone + t.whatsapp + t.enquiries });
  return { from: days[0], to: days[days.length - 1], series, totals: withLeads(totals), previous: withLeads(previous) };
}

exports.getDashboardStats = async (req, res) => {
  try {
    const range = [7, 30, 90].includes(Number(req.query.range)) ? Number(req.query.range) : 30;
    const now = new Date();
    const in7 = new Date(now.getTime() + 7 * DAY);
    const in30 = new Date(now.getTime() + 30 * DAY);
    const monthStart = startOfMonth(0);
    const lastMonthStart = startOfMonth(-1);
    const activeSub = { status: "active", endDate: { $gte: now } };

    const [
      totalUsers, totalOwners, blockedUsers, totalBusinesses, totalEnquiries, pendingApprovals, newUsersThisMonth,
      businessStatus, topCategories, topAreas, verifiedCount, featuredCount,
      recentPending, recentEnquiries,
      userGrowth, businessGrowth, enquiryGrowth, revenueGrowth,
      revThis, revLast, revAll, byPlan, byMode, activeSubs, expiring7, renewalsDue,
      ratingRows, pendingReviews, reportedReviews, newEnquiries,
      adAgg, adsLive, adsEnding, topAds,
      traffic,
      latestBiz, latestReviews, latestEnq, latestSubs, latestUsers,
    ] = await Promise.all([
      User.countDocuments({ role: "customer" }),
      User.countDocuments({ role: "business" }),
      User.countDocuments({ isBlocked: true }),
      Business.countDocuments(),
      Enquiry.countDocuments({ isSpam: { $ne: true } }),
      Business.countDocuments({ status: "pending" }),
      User.countDocuments({ role: "customer", createdAt: { $gte: monthStart } }),
      Business.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      Business.aggregate([{ $match: { status: "approved" } }, { $group: { _id: "$category", count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 6 }]),
      Business.aggregate([{ $match: { status: "approved", area: { $nin: [null, ""] } } }, { $group: { _id: "$area", count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 6 }]),
      Business.countDocuments({ status: "approved", isVerified: true }),
      Business.countDocuments({ status: "approved", isFeatured: true }),
      Business.find({ status: "pending" }).sort({ createdAt: -1 }).limit(5).select("name category area createdAt"),
      Enquiry.find({ isSpam: { $ne: true } }).sort({ createdAt: -1 }).limit(5).populate("business", "name").select("name message business createdAt"),
      monthlyCounts(User, { role: "customer" }),
      monthlyCounts(Business),
      monthlyCounts(Enquiry, { isSpam: { $ne: true } }),
      monthlySums(Subscription, "amount", { status: "active" }),
      Subscription.aggregate([{ $match: { status: "active", createdAt: { $gte: monthStart } } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      Subscription.aggregate([{ $match: { status: "active", createdAt: { $gte: lastMonthStart, $lt: monthStart } } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
      Subscription.aggregate([{ $match: { status: "active" } }, { $group: { _id: null, total: { $sum: "$amount" }, n: { $sum: 1 } } }]),
      Subscription.aggregate([{ $match: { status: "active" } }, { $group: { _id: "$planName", amount: { $sum: "$amount" }, count: { $sum: 1 } } }, { $sort: { amount: -1 } }, { $limit: 6 }]),
      Subscription.aggregate([{ $match: { status: "active" } }, { $group: { _id: "$paymentMode", amount: { $sum: "$amount" }, count: { $sum: 1 } } }, { $sort: { amount: -1 } }]),
      Subscription.countDocuments(activeSub),
      Subscription.countDocuments({ status: "active", endDate: { $gte: now, $lte: in7 } }),
      Subscription.find({ status: "active", endDate: { $gte: now, $lte: in30 } }).sort({ endDate: 1 }).limit(5).populate("business", "name area").select("business planName amount endDate"),
      Review.aggregate([{ $match: { status: "approved" } }, { $group: { _id: "$rating", count: { $sum: 1 } } }]),
      Review.countDocuments({ status: "pending" }),
      Review.countDocuments({ status: { $ne: "removed" }, reportCount: { $gt: 0 } }),
      Enquiry.countDocuments({ status: "new", isSpam: { $ne: true } }),
      Advertisement.aggregate([{ $group: { _id: null, impressions: { $sum: "$impressions" }, clicks: { $sum: "$clicks" }, total: { $sum: 1 } } }]),
      Advertisement.countDocuments({ isActive: true, startDate: { $lte: now }, endDate: { $gte: now } }),
      Advertisement.countDocuments({ isActive: true, endDate: { $gte: now, $lte: in7 } }),
      Advertisement.find().sort({ clicks: -1, impressions: -1 }).limit(4).select("title placement advertiser impressions clicks isActive endDate"),
      trafficFor(range),
      Business.find().sort({ createdAt: -1 }).limit(4).select("name category status createdAt"),
      Review.find().sort({ createdAt: -1 }).limit(4).populate("business", "name").select("rating business status createdAt"),
      Enquiry.find({ isSpam: { $ne: true } }).sort({ createdAt: -1 }).limit(4).populate("business", "name").select("name business createdAt"),
      Subscription.find().sort({ createdAt: -1 }).limit(4).populate("business", "name").select("business planName amount createdAt"),
      User.find({ role: "customer" }).sort({ createdAt: -1 }).limit(4).select("name createdAt"),
    ]);

    // ---- top businesses by views in the chosen range ----
    const topRows = await BusinessStat.aggregate([
      { $match: { day: { $gte: traffic.from, $lte: traffic.to } } },
      { $group: { _id: "$business", views: { $sum: "$views" }, phone: { $sum: "$phoneViews" }, whatsapp: { $sum: "$whatsapp" }, enquiries: { $sum: "$enquiries" } } },
      { $sort: { views: -1 } },
      { $limit: 6 },
    ]);
    const bizDocs = await Business.find({ _id: { $in: topRows.map((r) => r._id) } }).select("name category area averageRating reviewCount isVerified isFeatured");
    const bizMap = new Map(bizDocs.map((b) => [String(b._id), b]));
    const topBusinesses = topRows
      .map((r) => {
        const b = bizMap.get(String(r._id));
        if (!b) return null;
        return {
          _id: b._id, name: b.name, category: b.category, area: b.area, rating: b.averageRating || 0, reviewCount: b.reviewCount || 0,
          isVerified: b.isVerified, isFeatured: b.isFeatured,
          views: r.views, leads: r.phone + r.whatsapp + r.enquiries,
        };
      })
      .filter(Boolean);

    // ---- ratings ----
    const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    ratingRows.forEach((r) => { dist[r._id] = r.count; });
    const ratingCount = Object.values(dist).reduce((a, b) => a + b, 0);
    const ratingAvg = ratingCount ? Object.entries(dist).reduce((a, [k, v]) => a + Number(k) * v, 0) / ratingCount : 0;

    // ---- status map ----
    const statusMap = { pending: 0, approved: 0, rejected: 0, suspended: 0 };
    businessStatus.forEach((s) => (statusMap[s._id] = s.count));

    // ---- recent activity feed ----
    const activity = [
      ...latestBiz.map((b) => ({ type: "business", title: `${b.name} listed`, sub: `${b.category || "Uncategorised"} · ${b.status}`, at: b.createdAt })),
      ...latestReviews.map((r) => ({ type: "review", title: `${r.rating}★ review on ${r.business?.name || "a business"}`, sub: r.status === "pending" ? "Waiting for moderation" : r.status, at: r.createdAt })),
      ...latestEnq.map((q) => ({ type: "enquiry", title: `Enquiry from ${q.name || "a visitor"}`, sub: `to ${q.business?.name || "a business"}`, at: q.createdAt })),
      ...latestSubs.map((s) => ({ type: "payment", title: `${s.planName} plan · ₹${Number(s.amount || 0).toLocaleString("en-IN")}`, sub: s.business?.name || "a business", at: s.createdAt })),
      ...latestUsers.map((u) => ({ type: "user", title: `${u.name} joined`, sub: "New customer", at: u.createdAt })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 9);

    const ad = adAgg[0] || { impressions: 0, clicks: 0, total: 0 };

    res.json({
      range,
      cards: {
        totalUsers, totalOwners, blockedUsers, totalBusinesses, totalEnquiries, pendingApprovals, newUsersThisMonth,
        approvedBusinesses: statusMap.approved, verifiedBusinesses: verifiedCount, featuredBusinesses: featuredCount,
        revenueThisMonth: revThis[0]?.total || 0,
        revenueLastMonth: revLast[0]?.total || 0,
        revenueAllTime: revAll[0]?.total || 0,
      },
      businessStatus: statusMap,
      topCategories: topCategories.map((c) => ({ name: c._id, count: c.count })),
      topAreas: topAreas.map((c) => ({ name: c._id, count: c.count })),
      recentPending,
      recentEnquiries,
      growth: userGrowth.map((u, i) => ({
        label: u.label,
        users: u.value,
        businesses: businessGrowth[i].value,
        enquiries: enquiryGrowth[i].value,
        revenue: revenueGrowth[i].value,
      })),
      traffic,
      topBusinesses,
      reviews: { average: Number(ratingAvg.toFixed(2)), count: ratingCount, distribution: dist, pending: pendingReviews, reported: reportedReviews },
      subscriptions: {
        active: activeSubs, expiringSoon: expiring7, totalSold: revAll[0]?.n || 0,
        byPlan: byPlan.map((p) => ({ name: p._id, amount: p.amount, count: p.count })),
        byMode: byMode.map((p) => ({ name: p._id, amount: p.amount, count: p.count })),
        renewalsDue: renewalsDue.map((s) => ({ _id: s._id, business: s.business?.name || "Deleted business", area: s.business?.area || "", plan: s.planName, amount: s.amount, endDate: s.endDate })),
      },
      ads: {
        live: adsLive, ending: adsEnding, total: ad.total, impressions: ad.impressions, clicks: ad.clicks,
        ctr: ad.impressions ? Number(((ad.clicks / ad.impressions) * 100).toFixed(2)) : 0,
        top: topAds,
      },
      attention: { pendingApprovals, pendingReviews, reportedReviews, newEnquiries, expiringSubs: expiring7, adsEnding },
      activity,
    });
  } catch (err) {
    console.error("Dashboard error:", err);
    res.status(500).json({ message: "Could not load dashboard data" });
  }
};
