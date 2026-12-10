// The business owner panel: list a business, keep it up to date, answer leads and reviews, see analytics.
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const Business = require("../models/Business");
const Category = require("../models/Category");
const Enquiry = require("../models/Enquiry");
const Review = require("../models/Review");
const BusinessStat = require("../models/BusinessStat");
const AREAS = require("../config/areas");
const v = require("../utils/validators");
const { createWithSlug } = require("../utils/slug");
const { istParts, toMin } = require("../utils/hours");
const { UPLOAD_DIR_BIZ, PRIVATE_DIR_DOCS } = require("../middleware/upload");

const MAX_BUSINESSES = 10;
const removeFiles = (files) => (files || []).forEach((f) => { try { fs.unlinkSync(f.path); } catch { /* already gone */ } });  // synchronous: the folder is clean when the answer is sent
const own = (req) => (mongoose.isValidObjectId(req.params.id) ? Business.findOne({ _id: req.params.id, owner: req.account._id }) : null);

// Checks and cleans the text fields of a business. Returns { error } or { data }.
const parseBusiness = async (b, { requireAll }) => {
  const d = {};
  const need = (key, ok, msg) => { if (b[key] !== undefined || requireAll) { if (!ok) throw new Error(msg); } };
  try {
    const name = v.text(b.name, 120);
    need("name", name.length >= 3, "Business name must be at least 3 characters"); if (b.name !== undefined || requireAll) d.name = name;

    if (b.category !== undefined || requireAll) {
      const cat = await Category.findOne({ name: v.text(b.category, 60), parent: null, isActive: true });
      if (!cat) throw new Error("Please choose a category from the list");
      d.category = cat.name;
      const subName = v.text(b.subcategory, 60);
      if (subName) {
        const sub = await Category.findOne({ name: subName, parent: cat._id, isActive: true });
        if (!sub) throw new Error("That subcategory does not belong to the chosen category");
        d.subcategory = sub.name;
      } else d.subcategory = "";
    }
    if (b.area !== undefined || requireAll) { if (!AREAS.includes(v.text(b.area, 40))) throw new Error("Please choose an area of Nagpur from the list"); d.area = v.text(b.area, 40); }
    need("address", v.text(b.address, 200).length >= 8, "Please enter the full address (at least 8 characters)"); if (b.address !== undefined || requireAll) d.address = v.text(b.address, 200);

    if (b.phone !== undefined || requireAll) { const p = v.normalizePhone(b.phone); if (!v.isPhone(p)) throw new Error("Please enter a valid mobile number or Nagpur landline (0712...)"); d.phone = p; }
    if (b.whatsapp !== undefined) { const w = v.normalizePhone(b.whatsapp); if (w && !v.isMobile(w)) throw new Error("WhatsApp number must be a 10-digit mobile number"); d.whatsapp = w; }
    if (b.email !== undefined) { const e = v.text(b.email, 120).toLowerCase(); if (e && !v.isEmail(e)) throw new Error("That email address does not look right"); d.email = e; }
    if (b.website !== undefined) { const w = v.text(b.website, 200); if (w && !v.isHttpUrl(w)) throw new Error("Website must start with http:// or https://"); d.website = w; }
    if (b.description !== undefined || requireAll) { const x = v.text(b.description, 2000); if (x.length < 20) throw new Error("Please describe the business in at least 20 characters"); d.description = x; }
    if (b.tags !== undefined) {
      const arr = (Array.isArray(b.tags) ? b.tags : String(b.tags).split(",")).map((t) => v.text(t, 30).toLowerCase()).filter(Boolean);
      if (arr.length > 10) throw new Error("Add at most 10 keywords");
      d.tags = [...new Set(arr)];
    }
  } catch (e) { return { error: e.message }; }
  return { data: d };
};

// GET /api/owner/summary
exports.summary = async (req, res) => {
  const mine = await Business.find({ owner: req.account._id }).select("_id status").lean();
  const ids = mine.map((b) => b._id);
  const [newLeads, totalLeads, pendingReviews] = await Promise.all([
    Enquiry.countDocuments({ business: { $in: ids }, status: "new", isSpam: { $ne: true } }),
    Enquiry.countDocuments({ business: { $in: ids }, isSpam: { $ne: true } }),
    Review.countDocuments({ business: { $in: ids }, status: "approved", "reply.text": { $exists: false } }),
  ]);
  res.json({ businesses: mine.length, approved: mine.filter((b) => b.status === "approved").length, pending: mine.filter((b) => b.status === "pending").length, newLeads, totalLeads, reviewsToAnswer: pendingReviews });
};

// GET /api/owner/businesses
exports.list = async (req, res) => {
  const rows = await Business.find({ owner: req.account._id }).sort({ createdAt: -1 }).select("name slug category area status statusReason averageRating reviewCount photos logo createdAt").lean();
  res.json({ businesses: rows });
};

// POST /api/owner/businesses  (multipart: text fields + 1 to 3 "documents")
exports.create = async (req, res) => {
  const files = req.files || [];
  try {
    if (files.length < 1) return res.status(400).json({ message: "Please upload at least one document (for example a shop licence or GST certificate) so we can verify your business" });
    if ((await Business.countDocuments({ owner: req.account._id })) >= MAX_BUSINESSES) { removeFiles(files); return res.status(400).json({ message: `You can list at most ${MAX_BUSINESSES} businesses` }); }
    const { error, data } = await parseBusiness(req.body, { requireAll: true });
    if (error) { removeFiles(files); return res.status(400).json({ message: error }); }
    if (await Business.exists({ owner: req.account._id, name: data.name, area: data.area })) { removeFiles(files); return res.status(409).json({ message: "You have already listed a business with this name in this area" }); }
    const documents = files.map((f, i) => ({ type: "Verification document", name: (v.text(req.body[`docName${i}`], 60) || path.basename(f.originalname || "document")).replace(/[^\w .()-]/g, "").slice(0, 60) || "document", url: "/api/admin/documents/" + path.basename(f.path) }));
    const b = await createWithSlug(Business, { ...data, owner: req.account._id, status: "pending", documents, statusHistory: [] }, `${data.name} ${data.area}`);
    // TODO (Module 37 - Notifications): confirm to the owner that the listing was received; tell admins a new listing is waiting.
    res.status(201).json({ id: b._id, slug: b.slug, status: b.status });
  } catch (err) { removeFiles(files); console.error("owner.create:", err); res.status(500).json({ message: "Could not save your business" }); }
};

// GET /api/owner/businesses/:id
exports.get = async (req, res) => {
  const b = await own(req);
  if (!b) return res.status(404).json({ message: "Business not found" });
  res.json(b);
};

// PUT /api/owner/businesses/:id   (only these text fields can be changed here)
exports.update = async (req, res) => {
  try {
    const b = await own(req);
    if (!b) return res.status(404).json({ message: "Business not found" });
    const { error, data } = await parseBusiness(req.body, { requireAll: false });
    if (error) return res.status(400).json({ message: error });
    b.set(data);
    await b.save();
    res.json(b);
  } catch (err) { console.error("owner.update:", err); res.status(500).json({ message: "Could not save your changes" }); }
};

// PUT /api/owner/businesses/:id/hours   body { hours: [7 x {day, closed, open, close}], holidays: [YYYY-MM-DD] }
exports.setHours = async (req, res) => {
  const b = await own(req);
  if (!b) return res.status(404).json({ message: "Business not found" });
  const { hours, holidays = [] } = req.body;
  if (!Array.isArray(hours) || hours.length !== 7) return res.status(400).json({ message: "Please give the hours for all 7 days" });
  const clean = [];
  for (let day = 0; day < 7; day++) {
    const h = hours.find((x) => Number(x?.day) === day);
    if (!h) return res.status(400).json({ message: "Each day from 0 to 6 must appear once" });
    if (h.closed === true) { clean.push({ day, closed: true, open: "00:00", close: "00:00" }); continue; }
    const ok = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!ok.test(String(h.open)) || !ok.test(String(h.close))) return res.status(400).json({ message: "Times must look like 09:30" });
    if (toMin(h.close) <= toMin(h.open)) return res.status(400).json({ message: "Closing time must be after opening time" });
    clean.push({ day, closed: false, open: h.open, close: h.close });
  }
  if (!Array.isArray(holidays) || holidays.length > 30 || !holidays.every((d) => v.isRealDay(d))) return res.status(400).json({ message: "Holidays must be real dates (YYYY-MM-DD), at most 30" });
  b.hours = clean; b.holidays = [...new Set(holidays)].sort();
  await b.save();
  res.json({ hours: b.hours, holidays: b.holidays });
};

// PUT /api/owner/businesses/:id/services   body { services: [{ name, price?, description? }] }
exports.setServices = async (req, res) => {
  const b = await own(req);
  if (!b) return res.status(404).json({ message: "Business not found" });
  const list = req.body.services;
  if (!Array.isArray(list) || list.length > 30) return res.status(400).json({ message: "Add at most 30 products or services" });
  const clean = [];
  for (const s of list) {
    const name = v.text(s?.name, 80);
    if (name.length < 2) return res.status(400).json({ message: "Every item needs a name" });
    let price = null;
    if (s.price !== undefined && s.price !== null && s.price !== "") { price = Number(s.price); if (!Number.isFinite(price) || price < 0 || price > 10000000) return res.status(400).json({ message: `Price of "${name}" must be a number from 0 to 1,00,00,000` }); }
    clean.push({ name, price, description: v.text(s.description, 200) });
  }
  b.services = clean;
  await b.save();
  res.json({ services: b.services });
};

// POST /api/owner/businesses/:id/photos  (multipart "photos", up to 8 in total)
exports.addPhotos = async (req, res) => {
  const files = req.files || [];
  const b = await own(req);
  if (!b) { removeFiles(files); return res.status(404).json({ message: "Business not found" }); }
  if (!files.length) return res.status(400).json({ message: "Please choose at least one photo" });
  if (b.photos.length + files.length > 8) { removeFiles(files); return res.status(400).json({ message: "A business can have at most 8 photos" }); }
  b.photos.push(...files.map((f) => "/uploads/biz/" + path.basename(f.path)));
  await b.save();
  res.status(201).json({ photos: b.photos });
};

// DELETE /api/owner/businesses/:id/photos   body { url }
exports.removePhoto = async (req, res) => {
  const b = await own(req);
  if (!b) return res.status(404).json({ message: "Business not found" });
  const url = v.text(req.body.url, 200);
  if (!b.photos.includes(url)) return res.status(404).json({ message: "Photo not found" });
  b.photos = b.photos.filter((p) => p !== url);
  await b.save();
  if (url.startsWith("/uploads/biz/")) { try { fs.unlinkSync(path.join(UPLOAD_DIR_BIZ, path.basename(url))); } catch { /* already gone */ } }
  res.json({ photos: b.photos });
};

// POST /api/owner/businesses/:id/logo  (multipart "logo")
exports.setLogo = async (req, res) => {
  const files = req.files || [];
  const b = await own(req);
  if (!b) { removeFiles(files); return res.status(404).json({ message: "Business not found" }); }
  if (!files.length) return res.status(400).json({ message: "Please choose a logo image" });
  const old = b.logo;
  b.logo = "/uploads/biz/" + path.basename(files[0].path);
  await b.save();
  if (old && old.startsWith("/uploads/biz/") && !b.photos.includes(old)) { try { fs.unlinkSync(path.join(UPLOAD_DIR_BIZ, path.basename(old))); } catch { /* already gone */ } }
  res.json({ logo: b.logo });
};

// POST /api/owner/businesses/:id/documents  (multipart "documents") - send documents again after a rejection
exports.resubmit = async (req, res) => {
  const files = req.files || [];
  const b = await own(req);
  if (!b) { removeFiles(files); return res.status(404).json({ message: "Business not found" }); }
  if (b.status !== "rejected" && b.status !== "pending") { removeFiles(files); return res.status(409).json({ message: "Documents can only be sent again while the listing is pending or after it was rejected" }); }
  if (!files.length) return res.status(400).json({ message: "Please choose at least one document" });
  if (b.documents.length + files.length > 6) { removeFiles(files); return res.status(400).json({ message: "You can keep at most 6 documents. Contact support to remove old ones." }); }
  b.documents.push(...files.map((f) => ({ type: "Verification document", name: (path.basename(f.originalname || "document")).replace(/[^\w .()-]/g, "").slice(0, 60) || "document", url: "/api/admin/documents/" + path.basename(f.path) })));
  if (b.status === "rejected") { b.status = "pending"; b.statusReason = ""; b.statusHistory.push({ status: "pending", reason: "Owner sent documents again" }); }
  await b.save();
  res.json({ status: b.status, documents: b.documents.length });
};

// GET /api/owner/leads?status=&businessId=&page=
exports.leads = async (req, res) => {
  const ids = (await Business.find({ owner: req.account._id }).select("_id").lean()).map((b) => b._id);
  const filter = { business: { $in: ids }, isSpam: { $ne: true } };
  if (["new", "contacted", "closed"].includes(req.query.status)) filter.status = req.query.status;
  if (mongoose.isValidObjectId(req.query.businessId) && ids.some((i) => String(i) === req.query.businessId)) filter.business = req.query.businessId;
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const [rows, total] = await Promise.all([
    Enquiry.find(filter).sort({ createdAt: -1 }).skip((page - 1) * 10).limit(10).populate("business", "name").select("name phone email message status createdAt business").lean(),
    Enquiry.countDocuments(filter),
  ]);
  res.json({ leads: rows, total, page, pages: Math.ceil(total / 10) || 1 });
};

// PATCH /api/owner/leads/:id   body { status }
exports.setLeadStatus = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid lead" });
  if (!["new", "contacted", "closed"].includes(req.body.status)) return res.status(400).json({ message: "Status must be new, contacted or closed" });
  const ids = (await Business.find({ owner: req.account._id }).select("_id").lean()).map((b) => b._id);
  const lead = await Enquiry.findOneAndUpdate({ _id: req.params.id, business: { $in: ids } }, { status: req.body.status }, { new: true }).select("status");
  if (!lead) return res.status(404).json({ message: "Lead not found" });
  res.json({ status: lead.status });
};

// GET /api/owner/reviews?businessId=
exports.reviews = async (req, res) => {
  const ids = (await Business.find({ owner: req.account._id }).select("_id").lean()).map((b) => b._id);
  const filter = { business: { $in: ids }, status: "approved" };
  if (mongoose.isValidObjectId(req.query.businessId) && ids.some((i) => String(i) === req.query.businessId)) filter.business = req.query.businessId;
  const rows = await Review.find(filter).sort({ createdAt: -1 }).limit(100).populate("business", "name").populate("user", "name").select("rating comment reply createdAt business user").lean();
  res.json({ reviews: rows.map((r) => ({ id: r._id, rating: r.rating, comment: r.comment, reply: r.reply?.text ? r.reply : null, date: r.createdAt, business: r.business?.name, reviewer: String(r.user?.name || "Customer").split(" ")[0] })) });
};

// POST /api/owner/reviews/:id/reply   body { text }
exports.replyToReview = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid review" });
  const text = v.text(req.body.text, 500);
  if (text.length < 2) return res.status(400).json({ message: "Please write your reply" });
  const ids = (await Business.find({ owner: req.account._id }).select("_id").lean()).map((b) => b._id);
  const r = await Review.findOneAndUpdate({ _id: req.params.id, business: { $in: ids }, status: "approved" }, { reply: { text, at: new Date() } }, { new: true }).select("reply");
  if (!r) return res.status(404).json({ message: "Review not found" });
  res.json({ reply: r.reply });
};

// GET /api/owner/analytics?businessId=&days=30
exports.analytics = async (req, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const mine = await Business.find({ owner: req.account._id }).select("_id name").lean();
  let ids = mine.map((b) => b._id);
  if (mongoose.isValidObjectId(req.query.businessId) && ids.some((i) => String(i) === req.query.businessId)) ids = [new mongoose.Types.ObjectId(req.query.businessId)];
  const today = istParts().ymd;
  const from = new Date(Date.parse(today + "T00:00:00Z") - (days - 1) * 86400000).toISOString().slice(0, 10);
  const rows = await BusinessStat.aggregate([
    { $match: { business: { $in: ids }, day: { $gte: from, $lte: today } } },
    { $group: { _id: "$day", views: { $sum: "$views" }, phoneViews: { $sum: "$phoneViews" }, whatsapp: { $sum: "$whatsapp" }, enquiries: { $sum: "$enquiries" } } },
  ]);
  const map = new Map(rows.map((r) => [r._id, r]));
  const series = [];
  for (let t = Date.parse(from + "T00:00:00Z"); t <= Date.parse(today + "T00:00:00Z"); t += 86400000) {
    const key = new Date(t).toISOString().slice(0, 10), r = map.get(key);
    series.push({ day: key, views: r?.views || 0, phoneViews: r?.phoneViews || 0, whatsapp: r?.whatsapp || 0, enquiries: r?.enquiries || 0 });
  }
  const totals = series.reduce((a, s) => ({ views: a.views + s.views, phoneViews: a.phoneViews + s.phoneViews, whatsapp: a.whatsapp + s.whatsapp, enquiries: a.enquiries + s.enquiries }), { views: 0, phoneViews: 0, whatsapp: 0, enquiries: 0 });
  res.json({ days, series, totals });
};

exports._PRIVATE_DIR_DOCS = PRIVATE_DIR_DOCS;
