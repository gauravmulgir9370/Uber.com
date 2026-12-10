// Reports & Analytics (Module 34): business, user and revenue reports + CSV export.
// All dates are plain days (YYYY-MM-DD) read in Indian time (IST), so results do not depend on the server's timezone.
// Uses the models built in earlier modules: Business, User, Subscription.
const Business = require("../models/Business");
const User = require("../models/User");
const Subscription = require("../models/Subscription");

const DAY = 24 * 3600 * 1000;
const TZ = "Asia/Kolkata";   // change both lines if you ever need another timezone
const TZ_OFFSET = "+05:30";
const DATE_RX = /^\d{4}-\d{2}-\d{2}$/;
const EXPORT_LIMIT = 10000;

// ---------- date helpers ----------
const ymdToUtc = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const shiftDays = (s, n) => new Date(ymdToUtc(s) + n * DAY).toISOString().slice(0, 10);
const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const isRealDate = (s) => DATE_RX.test(s) && new Date(ymdToUtc(s)).toISOString().slice(0, 10) === s;
const startOf = (s) => new Date(`${s}T00:00:00${TZ_OFFSET}`);
const endOf = (s) => new Date(`${s}T23:59:59.999${TZ_OFFSET}`);

const parseRange = (q) => {
  const to = q.to || todayIST();
  const from = q.from || shiftDays(to, -29);
  if (!isRealDate(from) || !isRealDate(to)) return { error: "Please choose a valid date range" };
  if (from > to) return { error: "Start date cannot be after the end date" };
  const days = (ymdToUtc(to) - ymdToUtc(from)) / DAY + 1;
  if (days > 731) return { error: "Please choose a range of at most 2 years" };

  const prevTo = shiftDays(from, -1);
  const prevFrom = shiftDays(from, -days);
  return {
    from, to, days,
    group: days <= 92 ? "day" : "month",
    start: startOf(from), end: endOf(to),
    prevStart: startOf(prevFrom), prevEnd: endOf(prevTo),
  };
};

// every day (or month) in the range, so charts have no gaps
const bucketKeys = (from, to, group) => {
  const keys = [];
  if (group === "day") {
    for (let t = ymdToUtc(from); t <= ymdToUtc(to); t += DAY) keys.push(new Date(t).toISOString().slice(0, 10));
  } else {
    let [y, m] = from.split("-").map(Number);
    const [ty, tm] = to.split("-").map(Number);
    while (y < ty || (y === ty && m <= tm)) {
      keys.push(`${y}-${String(m).padStart(2, "0")}`);
      if (++m > 12) { m = 1; y++; }
    }
  }
  return keys;
};

const dateKey = (group) => ({
  $dateToString: { format: group === "day" ? "%Y-%m-%d" : "%Y-%m", date: "$createdAt", timezone: TZ },
});

const pctChange = (cur, prev) => (prev === 0 ? (cur === 0 ? 0 : null) : Math.round(((cur - prev) / prev) * 1000) / 10); // null = nothing earlier to compare
const round2 = (n) => Math.round(n * 100) / 100;
const rangeInfo = (r) => ({ from: r.from, to: r.to, days: r.days, group: r.group });

// rows from $group -> one entry per bucket
const fill = (rows, keys, pick) => {
  const map = new Map(rows.map((r) => [r._id, r]));
  return keys.map((key) => ({ key, ...pick(map.get(key)) }));
};

const badRange = (res, error) => res.status(400).json({ message: error });

// ---------- BUSINESS REPORT ----------
// GET /api/admin/reports/business?from=&to=
exports.businessReport = async (req, res) => {
  try {
    const r = parseRange(req.query);
    if (r.error) return badRange(res, r.error);
    const inRange = { createdAt: { $gte: r.start, $lte: r.end } };

    const startToday = startOf(todayIST());
    const [total, prevTotal, overall, byStatus, byCategory, byArea, seriesRows, newToday, newWeek, verified, speed, latest, beforeRange] = await Promise.all([
      Business.countDocuments(inRange),
      Business.countDocuments({ createdAt: { $gte: r.prevStart, $lte: r.prevEnd } }),
      Business.countDocuments(),
      Business.aggregate([{ $match: inRange }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
      Business.aggregate([
        { $match: inRange },
        { $group: { _id: { $ifNull: ["$category", "Uncategorised"] }, n: { $sum: 1 } } },
        { $sort: { n: -1 } }, { $limit: 8 },
      ]),
      Business.aggregate([
        { $match: inRange },
        { $group: { _id: { $ifNull: ["$area", "Not set"] }, n: { $sum: 1 } } },
        { $sort: { n: -1 } }, { $limit: 8 },
      ]),
      Business.aggregate([{ $match: inRange }, { $group: { _id: dateKey(r.group), n: { $sum: 1 } } }]),
      Business.countDocuments({ createdAt: { $gte: startToday } }),
      Business.countDocuments({ createdAt: { $gte: new Date(Date.now() - 7 * DAY) } }),
      Business.countDocuments({ ...inRange, isVerified: true }),
      Business.aggregate([
        { $match: { ...inRange, reviewedAt: { $ne: null }, status: { $in: ["approved", "rejected"] } } },
        { $group: { _id: null, avg: { $avg: { $divide: [{ $subtract: ["$reviewedAt", "$createdAt"] }, 3600000] } } } },
      ]),
      Business.find(inRange).sort({ createdAt: -1 }).limit(10).populate("owner", "name phone").select("name category area status createdAt isVerified owner").lean(),
      Business.countDocuments({ createdAt: { $lt: r.start } }),
    ]);

    const status = { pending: 0, approved: 0, rejected: 0, suspended: 0 };
    byStatus.forEach((s) => { if (s._id in status) status[s._id] = s.n; });

    res.json({
      range: rangeInfo(r),
      summary: {
        total, previous: prevTotal, changePct: pctChange(total, prevTotal),
        approved: status.approved, pending: status.pending,
        approvedPct: total ? Math.round((status.approved / total) * 100) : null,
        allTimeTotal: overall,
        newToday, newWeek, verified,
        verifiedPct: total ? Math.round((verified / total) * 100) : null,
        avgApprovalHours: speed[0] ? Math.round(speed[0].avg * 10) / 10 : null,   // hours from sign-up to a decision
        rejected: status.rejected,
        perDay: Math.round((total / r.days) * 10) / 10,
      },
      series: (() => {
        let running = beforeRange;                                               // running total of all listings
        return fill(seriesRows, bucketKeys(r.from, r.to, r.group), (x) => ({ count: x ? x.n : 0 }))
          .map((p) => ({ ...p, cumulative: (running += p.count) }));
      })(),
      latest: latest.map((b) => ({ _id: b._id, name: b.name, category: b.category, area: b.area, status: b.status, isVerified: b.isVerified, ownerName: b.owner?.name || "", createdAt: b.createdAt })),
      byStatus: status,
      byCategory: byCategory.map((c) => ({ name: c._id, count: c.n })),
      byArea: byArea.map((a) => ({ name: a._id, count: a.n })),
    });
  } catch (err) {
    console.error("businessReport:", err);
    res.status(500).json({ message: "Could not build the business report" });
  }
};

// ---------- USER REPORT ----------
// GET /api/admin/reports/users?from=&to=
exports.userReport = async (req, res) => {
  try {
    const r = parseRange(req.query);
    if (r.error) return badRange(res, r.error);
    const inRange = { createdAt: { $gte: r.start, $lte: r.end } };

    const [total, prevTotal, overall, blocked, byRole, seriesRows, latest] = await Promise.all([
      User.countDocuments(inRange),
      User.countDocuments({ createdAt: { $gte: r.prevStart, $lte: r.prevEnd } }),
      User.countDocuments(),
      User.countDocuments({ isBlocked: true }),
      User.aggregate([{ $match: inRange }, { $group: { _id: "$role", n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
      User.aggregate([{ $match: inRange }, { $group: { _id: dateKey(r.group), n: { $sum: 1 } } }]),
      User.find(inRange).sort({ createdAt: -1 }).limit(10).select("name email role isBlocked createdAt").lean(),
    ]);

    res.json({
      range: rangeInfo(r),
      latest: latest.map((u) => ({ _id: u._id, name: u.name, email: u.email, role: u.role, isBlocked: Boolean(u.isBlocked), createdAt: u.createdAt })),
      summary: { total, previous: prevTotal, changePct: pctChange(total, prevTotal), allTimeTotal: overall, blocked, perDay: Math.round((total / r.days) * 10) / 10 },
      series: fill(seriesRows, bucketKeys(r.from, r.to, r.group), (x) => ({ count: x ? x.n : 0 })),
      byRole: byRole.map((x) => ({ name: x._id || "unknown", count: x.n })),
    });
  } catch (err) {
    console.error("userReport:", err);
    res.status(500).json({ message: "Could not build the user report" });
  }
};

// ---------- REVENUE REPORT ----------
// GET /api/admin/reports/revenue?from=&to=   (cancelled subscriptions are not counted as revenue)
exports.revenueReport = async (req, res) => {
  try {
    const r = parseRange(req.query);
    if (r.error) return badRange(res, r.error);
    const counted = { status: "active", createdAt: { $gte: r.start, $lte: r.end } };
    const now = new Date();

    const [totals, prevTotals, byPlan, byMode, seriesRows, cancelled, renewalsDue, latest] = await Promise.all([
      Subscription.aggregate([
        { $match: counted },
        { $group: { _id: null, revenue: { $sum: "$amount" }, n: { $sum: 1 }, paid: { $sum: { $cond: [{ $gt: ["$amount", 0] }, 1, 0] } } } },
      ]),
      Subscription.aggregate([
        { $match: { status: "active", createdAt: { $gte: r.prevStart, $lte: r.prevEnd } } },
        { $group: { _id: null, revenue: { $sum: "$amount" } } },
      ]),
      Subscription.aggregate([
        { $match: counted },
        { $group: { _id: "$planName", revenue: { $sum: "$amount" }, n: { $sum: 1 } } },
        { $sort: { revenue: -1 } }, { $limit: 10 },
      ]),
      Subscription.aggregate([
        { $match: counted },
        { $group: { _id: "$paymentMode", revenue: { $sum: "$amount" }, n: { $sum: 1 } } },
        { $sort: { revenue: -1 } },
      ]),
      Subscription.aggregate([
        { $match: counted },
        { $group: { _id: dateKey(r.group), revenue: { $sum: "$amount" }, n: { $sum: 1 } } },
      ]),
      Subscription.aggregate([
        { $match: { status: "cancelled", createdAt: { $gte: r.start, $lte: r.end } } },
        { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: "$amount" } } },
      ]),
      Subscription.countDocuments({ status: "active", endDate: { $gte: now, $lte: new Date(now.getTime() + 30 * DAY) } }),
      Subscription.find({ createdAt: { $gte: r.start, $lte: r.end } }).sort({ createdAt: -1 }).limit(10).populate("business", "name").select("business planName amount paymentMode status createdAt").lean(),
    ]);

    const t = totals[0] || { revenue: 0, n: 0, paid: 0 };
    const prevRevenue = prevTotals[0]?.revenue || 0;

    res.json({
      range: rangeInfo(r),
      latest: latest.map((x) => ({ _id: x._id, business: x.business?.name || "Deleted business", plan: x.planName, amount: x.amount, mode: x.paymentMode, status: x.status, createdAt: x.createdAt })),
      summary: {
        revenue: round2(t.revenue), previous: round2(prevRevenue), changePct: pctChange(t.revenue, prevRevenue),
        subscriptions: t.n,
        averagePaid: t.paid ? round2(t.revenue / t.paid) : 0,   // average over paid subscriptions only (free ones excluded)
        cancelledCount: cancelled[0]?.n || 0, cancelledAmount: round2(cancelled[0]?.amount || 0),
        renewalsDue30: renewalsDue,                              // active plans ending in the next 30 days
      },
      series: fill(seriesRows, bucketKeys(r.from, r.to, r.group), (x) => ({ revenue: x ? round2(x.revenue) : 0, count: x ? x.n : 0 })),
      byPlan: byPlan.map((p) => ({ name: p._id, revenue: round2(p.revenue), count: p.n })),
      byMode: byMode.map((m) => ({ name: m._id, revenue: round2(m.revenue), count: m.n })),
    });
  } catch (err) {
    console.error("revenueReport:", err);
    res.status(500).json({ message: "Could not build the revenue report" });
  }
};

// ---------- CSV EXPORT ----------
// Spreadsheet apps run text that starts with = + - @ as a formula. Business names are typed by the public,
// so every text cell starting with one of those gets a leading ' (stops CSV/formula injection).
const csvCell = (v) => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const toCsv = (headers, rows) => "\uFEFF" + [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
const when = (d) =>
  d ? new Date(d).toLocaleString("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "";

// GET /api/admin/reports/export?type=business|users|revenue&from=&to=
exports.exportReport = async (req, res) => {
  try {
    const type = req.query.type;
    if (!["business", "users", "revenue"].includes(type)) return res.status(400).json({ message: "Unknown report type" });
    const r = parseRange(req.query);
    if (r.error) return badRange(res, r.error);
    const inRange = { createdAt: { $gte: r.start, $lte: r.end } };

    let headers, rows, truncated = false;

    if (type === "business") {
      const list = await Business.find(inRange).sort({ createdAt: -1 }).limit(EXPORT_LIMIT + 1)
        .populate("owner", "name phone").lean();
      truncated = list.length > EXPORT_LIMIT;
      headers = ["Name", "Category", "Subcategory", "Area", "Phone", "Status", "Owner", "Owner phone", "Added on"];
      rows = list.slice(0, EXPORT_LIMIT).map((b) => [b.name, b.category, b.subcategory, b.area, b.phone, b.status, b.owner?.name, b.owner?.phone, when(b.createdAt)]);
    } else if (type === "users") {
      const list = await User.find(inRange).select("name email phone role isBlocked createdAt").sort({ createdAt: -1 }).limit(EXPORT_LIMIT + 1).lean();
      truncated = list.length > EXPORT_LIMIT;
      headers = ["Name", "Email", "Phone", "Role", "Status", "Joined on"];
      rows = list.slice(0, EXPORT_LIMIT).map((u) => [u.name, u.email, u.phone, u.role, u.isBlocked ? "Blocked" : "Active", when(u.createdAt)]);
    } else {
      const list = await Subscription.find(inRange).sort({ createdAt: -1 }).limit(EXPORT_LIMIT + 1)
        .populate("business", "name").lean();
      truncated = list.length > EXPORT_LIMIT;
      headers = ["Date", "Business", "Plan", "Amount (INR)", "Payment mode", "Reference", "Plan start", "Plan end", "Status"];
      rows = list.slice(0, EXPORT_LIMIT).map((s) => [when(s.createdAt), s.business?.name, s.planName, s.amount, s.paymentMode, s.paymentRef, when(s.startDate), when(s.endDate), s.status]);
    }

    if (truncated) rows.push([`Export limited to the first ${EXPORT_LIMIT} rows. Choose a shorter date range for the rest.`]);

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="nagpurdial-${type}-${r.from}-to-${r.to}.csv"`);
    res.send(toCsv(headers, rows));
  } catch (err) {
    console.error("exportReport:", err);
    res.status(500).json({ message: "Could not export the report" });
  }
};
