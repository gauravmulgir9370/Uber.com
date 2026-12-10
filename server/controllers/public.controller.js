// The public side of NagpurDial: what visitors see (no login needed). Only APPROVED businesses are ever returned.
const mongoose = require("mongoose");
const Business = require("../models/Business");
const Category = require("../models/Category");
const Review = require("../models/Review");
const Enquiry = require("../models/Enquiry");
const Plan = require("../models/Plan");
const Subscription = require("../models/Subscription");
const BusinessStat = require("../models/BusinessStat");
const Wishlist = require("../models/Wishlist");
const AREAS = require("../config/areas");
const v = require("../utils/validators");
const { isOpenNow, istParts } = require("../utils/hours");

const PAGE = 10;

// ---------- featured = manual flag OR an active subscription whose plan includes a featured listing ----------
let featCache = { at: 0, ids: [] };
const featuredIds = async () => {
  const ttl = process.env.FEATURED_CACHE_MS !== undefined ? Number(process.env.FEATURED_CACHE_MS) : 60000;
  if (Date.now() - featCache.at < ttl) return featCache.ids;
  const now = new Date();
  const plans = await Plan.find({ featuredListing: true }).distinct("_id");
  const ids = plans.length ? await Subscription.distinct("business", { status: "active", plan: { $in: plans }, startDate: { $lte: now }, endDate: { $gte: now } }) : [];
  featCache = { at: Date.now(), ids: ids.map(String) };
  return featCache.ids;
};

const card = (b, ctx) => ({
  id: b._id, slug: b.slug, name: b.name, category: b.category, subcategory: b.subcategory, area: b.area, address: b.address,
  rating: b.averageRating || 0, reviewCount: b.reviewCount || 0, verified: !!b.isVerified,
  featured: ctx.featured.has(String(b._id)) || !!b.isFeatured,
  photo: (b.photos && b.photos[0]) || b.logo || "", openNow: isOpenNow(b.hours, b.holidays),
  phoneMasked: v.mask(v.normalizePhone(b.phone)), hasWhatsapp: !!(b.whatsapp || v.isMobile(v.normalizePhone(b.phone))),
  wishlisted: ctx.wish.has(String(b._id)),
});

const context = async (req, list) => {
  const featured = new Set(await featuredIds());
  let wish = new Set();
  if (req.user && mongoose.isValidObjectId(req.user.id) && list.length) {
    wish = new Set((await Wishlist.find({ user: req.user.id, business: { $in: list.map((b) => b._id) } }).select("business").lean()).map((w) => String(w.business)));
  }
  return { featured, wish };
};

const CARD_FIELDS = "slug name category subcategory area address averageRating reviewCount isVerified isFeatured photos logo hours holidays phone whatsapp";

// GET /api/public/config
exports.config = (req, res) => res.json({ city: "Nagpur", areas: AREAS });

// GET /api/public/categories  -> tree with counts of approved businesses
exports.categories = async (req, res) => {
  try {
    const [cats, counts, subCounts] = await Promise.all([
      Category.find({ isActive: true }).sort({ order: 1, name: 1 }).lean(),
      Business.aggregate([{ $match: { status: "approved" } }, { $group: { _id: "$category", n: { $sum: 1 } } }]),
      Business.aggregate([{ $match: { status: "approved" } }, { $group: { _id: { c: "$category", s: "$subcategory" }, n: { $sum: 1 } } }]),
    ]);
    const top = Object.fromEntries(counts.map((c) => [c._id, c.n]));
    const tree = cats.filter((c) => !c.parent).map((c) => ({
      name: c.name, slug: c.slug, count: top[c.name] || 0,
      children: cats.filter((s) => String(s.parent) === String(c._id)).map((s) => ({
        name: s.name, slug: s.slug, count: subCounts.find((x) => x._id.c === c.name && x._id.s === s.name)?.n || 0,
      })),
    }));
    res.json({ categories: tree });
  } catch (err) { console.error("categories:", err); res.status(500).json({ message: "Could not load categories" }); }
};

// GET /api/public/home
exports.home = async (req, res) => {
  try {
    const feat = await featuredIds();
    const [featured, topCats, areaCounts, totals] = await Promise.all([
      Business.find({ status: "approved", $or: [{ isFeatured: true }, { _id: { $in: feat } }] }).sort({ averageRating: -1, reviewCount: -1 }).limit(8).select(CARD_FIELDS).lean(),
      Business.aggregate([{ $match: { status: "approved" } }, { $group: { _id: "$category", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 12 }]),
      Business.aggregate([{ $match: { status: "approved" } }, { $group: { _id: "$area", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 14 }]),
      Promise.all([Business.countDocuments({ status: "approved" }), Review.countDocuments({ status: "approved" }), Category.countDocuments({ isActive: true, parent: null })]),
    ]);
    const catDocs = await Category.find({ name: { $in: topCats.map((c) => c._id) }, parent: null, isActive: true }).select("name slug").lean();
    const slugOf = Object.fromEntries(catDocs.map((c) => [c.name, c.slug]));
    const ctx = await context(req, featured);
    res.json({
      featured: featured.map((b) => card(b, ctx)),
      topCategories: topCats.filter((c) => slugOf[c._id]).map((c) => ({ name: c._id, slug: slugOf[c._id], count: c.n })),
      topAreas: areaCounts.filter((a) => a._id).map((a) => ({ name: a._id, count: a.n })),
      totals: { businesses: totals[0], reviews: totals[1], categories: totals[2] },
    });
  } catch (err) { console.error("home:", err); res.status(500).json({ message: "Could not load the home page" }); }
};

// GET /api/public/suggest?q=  (search-box autocomplete)
exports.suggest = async (req, res) => {
  try {
    const q = v.text(req.query.q, 60);
    if (q.length < 2) return res.json({ suggestions: [] });
    const rx = new RegExp(v.escapeRegex(q), "i");
    const [cats, biz] = await Promise.all([
      Category.find({ isActive: true, name: rx }).limit(4).select("name slug parent").lean(),
      Business.find({ status: "approved", name: rx }).sort({ averageRating: -1 }).limit(5).select("name area slug").lean(),
    ]);
    const areas = AREAS.filter((a) => rx.test(a)).slice(0, 2);
    res.json({
      suggestions: [
        ...cats.map((c) => ({ type: "category", label: c.name, slug: c.slug })),
        ...biz.map((b) => ({ type: "business", label: b.name, sub: b.area, slug: b.slug })),
        ...areas.map((a) => ({ type: "area", label: a })),
      ],
    });
  } catch (err) { res.status(500).json({ message: "Could not load suggestions" }); }
};

// GET /api/public/search?q=&area=&category=&sort=&minRating=&verified=&openNow=&page=
exports.search = async (req, res) => {
  try {
    const q = v.text(req.query.q, 80);
    const area = v.text(req.query.area, 40);
    const sort = ["relevance", "rating", "newest"].includes(req.query.sort) ? req.query.sort : "relevance";
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const minRating = Math.min(Math.max(Number(req.query.minRating) || 0, 0), 5);
    const match = { status: "approved" };

    if (area) {
      if (!AREAS.includes(area)) return res.json({ results: [], total: 0, page: 1, pages: 1, note: "Unknown area" });
      match.area = area;
    }
    let categoryDoc = null;
    if (req.query.category) {
      categoryDoc = await Category.findOne({ slug: v.text(req.query.category, 80), isActive: true }).lean();
      if (!categoryDoc) return res.json({ results: [], total: 0, page: 1, pages: 1, note: "Unknown category" });
      if (categoryDoc.parent) {
        const parent = await Category.findById(categoryDoc.parent).lean();
        match.category = parent?.name; match.subcategory = categoryDoc.name;
      } else match.category = categoryDoc.name;
    }
    if (req.query.verified === "true") match.isVerified = true;
    if (minRating > 0) match.averageRating = { $gte: minRating };

    const terms = q.split(/\s+/).filter(Boolean).slice(0, 5);
    if (terms.length) {
      match.$and = terms.map((t) => {
        const rx = new RegExp(v.escapeRegex(t), "i");
        return { $or: [{ name: rx }, { category: rx }, { subcategory: rx }, { tags: rx }, { area: rx }, { description: rx }] };
      });
    }

    const feat = await featuredIds();
    const qEsc = v.escapeRegex(q);
    const featuredExpr = { $or: [{ $eq: ["$isFeatured", true] }, { $in: [{ $toString: "$_id" }, feat] }] };
    const score = { $add: [
      q ? { $cond: [{ $regexMatch: { input: "$name", regex: "^" + qEsc, options: "i" } }, 30, 0] } : 0,
      q ? { $cond: [{ $regexMatch: { input: "$name", regex: qEsc, options: "i" } }, 20, 0] } : 0,
      q ? { $cond: [{ $or: [{ $regexMatch: { input: { $ifNull: ["$category", ""] }, regex: qEsc, options: "i" } }, { $regexMatch: { input: { $ifNull: ["$subcategory", ""] }, regex: qEsc, options: "i" } }] }, 15, 0] } : 0,
      { $cond: [featuredExpr, 25, 0] }, { $cond: ["$isVerified", 8, 0] },
      { $multiply: [{ $ifNull: ["$averageRating", 0] }, 4] },
      { $multiply: [{ $ln: { $add: [{ $ifNull: ["$reviewCount", 0] }, 1] } }, 3] },
    ] };
    const order = sort === "rating" ? { averageRating: -1, reviewCount: -1, _id: 1 } : sort === "newest" ? { createdAt: -1, _id: 1 } : { score: -1, createdAt: -1, _id: 1 };
    const base = [{ $match: match }, { $addFields: { score } }, { $sort: order }];
    const project = { $project: Object.fromEntries(CARD_FIELDS.split(" ").map((f) => [f, 1])) };

    let rows, total;
    if (req.query.openNow === "true") {            // opening hours need today's time, so filter after loading (city-sized data)
      const all = await Business.aggregate([...base, project, { $limit: 400 }]);
      const open = all.filter((b) => isOpenNow(b.hours, b.holidays) === true);
      total = open.length;
      rows = open.slice((page - 1) * PAGE, page * PAGE);
    } else {
      [total, rows] = await Promise.all([Business.countDocuments(match), Business.aggregate([...base, { $skip: (page - 1) * PAGE }, { $limit: PAGE }, project])]);
    }
    const ctx = await context(req, rows);
    res.json({ results: rows.map((b) => card(b, ctx)), total, page, pages: Math.ceil(total / PAGE) || 1, category: categoryDoc ? { name: categoryDoc.name, slug: categoryDoc.slug } : null });
  } catch (err) { console.error("search:", err); res.status(500).json({ message: "Search failed. Please try again." }); }
};

const findApproved = (slug, select) => Business.findOne({ slug: v.text(String(slug), 90), status: "approved" }).select(select);
const bump = (business, field) => BusinessStat.updateOne({ business, day: istParts().ymd }, { $inc: { [field]: 1 } }, { upsert: true }).catch(() => {});

// GET /api/public/businesses/:slug
exports.detail = async (req, res) => {
  try {
    const b = await findApproved(req.params.slug, "-statusHistory -documents -reviewedBy -reviewedAt -statusReason -owner").lean();
    if (!b) return res.status(404).json({ message: "This business was not found" });
    const ctx = await context(req, [b]);
    const breakdown = await Review.aggregate([{ $match: { business: b._id, status: "approved" } }, { $group: { _id: "$rating", n: { $sum: 1 } } }]);
    const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    breakdown.forEach((r) => { dist[r._id] = r.n; });
    const { day } = istParts();
    res.json({
      ...card(b, ctx), description: b.description, tags: b.tags, services: b.services, photos: b.photos, logo: b.logo,
      website: b.website, hours: b.hours, holidays: b.holidays, today: day, ratingBreakdown: dist, since: b.createdAt,
    });
  } catch (err) { console.error("detail:", err); res.status(500).json({ message: "Could not load this business" }); }
};

// POST /api/public/businesses/:slug/events   body { type: "view" }
exports.event = async (req, res) => {
  const b = await findApproved(req.params.slug, "_id");
  if (!b) return res.status(404).json({ message: "This business was not found" });
  if (req.body.type !== "view") return res.status(400).json({ message: "Unknown event" });
  await bump(b._id, "views");
  res.json({ ok: true });
};

// POST /api/public/businesses/:slug/contact   body { channel: "phone" | "whatsapp" }
// Phone numbers are only sent when a visitor asks for them (and this is rate limited), which also makes scraping hard.
exports.contact = async (req, res) => {
  try {
    const b = await findApproved(req.params.slug, "name phone whatsapp");
    if (!b) return res.status(404).json({ message: "This business was not found" });
    const phone = v.normalizePhone(b.phone);
    if (req.body.channel === "phone") { await bump(b._id, "phoneViews"); return res.json({ phone }); }
    if (req.body.channel === "whatsapp") {
      const wa = v.normalizePhone(b.whatsapp) || (v.isMobile(phone) ? phone : "");
      if (!v.isMobile(wa)) return res.status(404).json({ message: "This business has no WhatsApp number" });
      await bump(b._id, "whatsapp");
      const text = encodeURIComponent(`Hello ${b.name}, I found you on NagpurDial.`);
      return res.json({ url: `https://wa.me/91${wa}?text=${text}` });
    }
    res.status(400).json({ message: "Unknown channel" });
  } catch (err) { res.status(500).json({ message: "Could not get the contact details" }); }
};

// POST /api/public/businesses/:slug/enquiries   body { name, phone, email?, message, company? }
exports.enquire = async (req, res) => {
  try {
    const b = await findApproved(req.params.slug, "_id name");
    if (!b) return res.status(404).json({ message: "This business was not found" });
    if (v.text(req.body.company, 50)) return res.status(201).json({ ok: true });      // hidden "company" box is a trap for bots: pretend success, save nothing
    const name = v.text(req.body.name, 80), message = v.text(req.body.message, 500), email = v.text(req.body.email, 120).toLowerCase();
    const phone = v.normalizePhone(req.body.phone);
    if (name.length < 2) return res.status(400).json({ message: "Please enter your name" });
    if (!v.isMobile(phone)) return res.status(400).json({ message: "Please enter a valid 10-digit mobile number" });
    if (email && !v.isEmail(email)) return res.status(400).json({ message: "That email address does not look right" });
    if (message.length < 10) return res.status(400).json({ message: "Please write at least 10 characters about what you need" });
    const dup = await Enquiry.exists({ business: b._id, phone, createdAt: { $gte: new Date(Date.now() - 10 * 60 * 1000) } });
    if (dup) return res.status(409).json({ message: "You already sent an enquiry a moment ago. The business will contact you soon." });
    await Enquiry.create({ business: b._id, user: mongoose.isValidObjectId(req.user?.id) ? req.user.id : undefined, name, phone, email: email || undefined, message });
    await bump(b._id, "enquiries");
    // TODO (Module 37 - Notifications): tell the business owner about the new lead (SMS / WhatsApp / email).
    res.status(201).json({ ok: true });
  } catch (err) { console.error("enquire:", err); res.status(500).json({ message: "Could not send your enquiry" }); }
};

// GET /api/public/businesses/:slug/reviews?page=
exports.reviews = async (req, res) => {
  try {
    const b = await findApproved(req.params.slug, "_id");
    if (!b) return res.status(404).json({ message: "This business was not found" });
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const filter = { business: b._id, status: "approved" };
    const [rows, total] = await Promise.all([
      Review.find(filter).sort({ createdAt: -1 }).skip((page - 1) * 5).limit(5).populate("user", "name").select("rating comment photos reply createdAt user").lean(),
      Review.countDocuments(filter),
    ]);
    res.json({
      reviews: rows.map((r) => {
        const parts = String(r.user?.name || "Customer").split(" ");
        return { id: r._id, rating: r.rating, comment: r.comment, reply: r.reply?.text ? r.reply : null, date: r.createdAt, name: parts[0] + (parts[1] ? " " + parts[1][0] + "." : "") };
      }),
      total, page, pages: Math.ceil(total / 5) || 1,
    });
  } catch (err) { res.status(500).json({ message: "Could not load reviews" }); }
};

// GET /api/public/businesses/:slug/similar
exports.similar = async (req, res) => {
  try {
    const b = await findApproved(req.params.slug, "_id category area");
    if (!b) return res.status(404).json({ message: "This business was not found" });
    const rows = await Business.find({ status: "approved", category: b.category, _id: { $ne: b._id } }).sort({ averageRating: -1, reviewCount: -1 }).limit(4).select(CARD_FIELDS).lean();
    const ctx = await context(req, rows);
    res.json({ results: rows.map((r) => card(r, ctx)) });
  } catch (err) { res.status(500).json({ message: "Could not load similar businesses" }); }
};

exports._card = card;
exports._context = context;
exports._CARD_FIELDS = CARD_FIELDS;
