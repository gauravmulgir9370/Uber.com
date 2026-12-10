// Advertisement Management (Module 32): banners and ads shown on the public site.
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const Advertisement = require("../models/Advertisement");
const { UPLOAD_DIR_ADS } = require("../middleware/upload");

const PLACEMENTS = ["home_banner", "category_page", "search_results", "sidebar"];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---- ad state (computed, never stored) ------------------------------------
// expired  : endDate is in the past
// paused   : admin switched it off
// scheduled: starts in the future
// live     : active and inside its date range
const stateOf = (ad, now = new Date()) => {
  if (ad.endDate < now) return "expired";
  if (!ad.isActive) return "paused";
  if (ad.startDate > now) return "scheduled";
  return "live";
};

const stateFilter = (state, now) => {
  switch (state) {
    case "expired":   return { endDate: { $lt: now } };
    case "paused":    return { isActive: false, endDate: { $gte: now } };
    case "scheduled": return { isActive: true, startDate: { $gt: now }, endDate: { $gte: now } };
    case "live":      return { isActive: true, startDate: { $lte: now }, endDate: { $gte: now } };
    default:          return {};
  }
};

// ---- helpers --------------------------------------------------------------
const removeFile = (imagePath) => {
  if (!imagePath || !imagePath.startsWith("/uploads/ads/")) return;
  try { fs.unlinkSync(path.join(UPLOAD_DIR_ADS, path.basename(imagePath))); } catch { /* already gone */ }
};
const discardUpload = (req) => { if (req.file) removeFile("/uploads/ads/" + req.file.filename); };

const DATE_RX = /^\d{4}-\d{2}-\d{2}$/;
// JavaScript silently turns "2026-02-30" into 2 March, so check that the day really exists.
const isRealDay = (s) => {
  if (!DATE_RX.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
// Dates are plain days (YYYY-MM-DD) in Indian time: an ad runs from the start of its first day to the end of its last day,
// whatever timezone the server itself is in.
const dayStart = (v) => new Date(`${v}T00:00:00+05:30`);
const dayEnd = (v) => new Date(`${v}T23:59:59.999+05:30`);

// Validates text fields from the multipart form. requireAll = true on create.
const parseFields = (body, requireAll) => {
  const data = {};

  if (body.title !== undefined || requireAll) {
    const title = String(body.title || "").trim();
    if (!title) return { error: "Title is required" };
    if (title.length > 80) return { error: "Title can be at most 80 characters" };
    data.title = title;
  }

  if (body.placement !== undefined || requireAll) {
    if (!PLACEMENTS.includes(body.placement)) return { error: "Please choose where the ad should appear" };
    data.placement = body.placement;
  }

  if (body.linkUrl !== undefined) {
    const raw = String(body.linkUrl).trim();
    if (raw) {
      try {
        const u = new URL(raw);
        if (!["http:", "https:"].includes(u.protocol)) throw new Error();
      } catch {
        return { error: "Link must be a full web address starting with http:// or https://" };
      }
    }
    data.linkUrl = raw;
  }

  if (body.advertiser !== undefined) data.advertiser = String(body.advertiser).trim().slice(0, 80);

  if (body.priority !== undefined) {
    const p = parseInt(body.priority, 10);
    if (Number.isNaN(p) || p < 0 || p > 100) return { error: "Priority must be a number from 0 to 100" };
    data.priority = p;
  }

  if (body.isActive !== undefined) data.isActive = body.isActive === true || body.isActive === "true";

  for (const key of ["startDate", "endDate"]) {
    if (body[key] !== undefined || requireAll) {
      if (!isRealDay(String(body[key] || ""))) return { error: "Please choose a valid start and end date" };
      data[key] = key === "startDate" ? dayStart(body[key]) : dayEnd(body[key]);
      if (Number.isNaN(data[key].getTime())) return { error: "Please choose a valid start and end date" };
    }
  }

  return { data };
};

// ---- handlers -------------------------------------------------------------

// GET /api/admin/ads?state=&placement=&search=&page=1&limit=10
exports.listAds = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);
    const now = new Date();

    const filter = { ...stateFilter(req.query.state, now) };
    if (PLACEMENTS.includes(req.query.placement)) filter.placement = req.query.placement;
    const search = (req.query.search || "").trim();
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ title: rx }, { advertiser: rx }];
    }

    const [ads, total, all, live, scheduled, paused, expired] = await Promise.all([
      Advertisement.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Advertisement.countDocuments(filter),
      Advertisement.countDocuments(),
      Advertisement.countDocuments(stateFilter("live", now)),
      Advertisement.countDocuments(stateFilter("scheduled", now)),
      Advertisement.countDocuments(stateFilter("paused", now)),
      Advertisement.countDocuments(stateFilter("expired", now)),
    ]);

    res.json({
      ads: ads.map((a) => ({ ...a.toObject(), state: stateOf(a, now) })),
      total, page, pages: Math.ceil(total / limit) || 1,
      counts: { all, live, scheduled, paused, expired },
    });
  } catch (err) {
    console.error("listAds:", err);
    res.status(500).json({ message: "Could not load advertisements" });
  }
};

// POST /api/admin/ads   (multipart/form-data, image field = "image")
exports.createAd = async (req, res) => {
  try {
    const { error, data } = parseFields(req.body, true);
    if (error || !req.file) {
      discardUpload(req);
      return res.status(400).json({ message: error || "Please upload a banner image" });
    }
    if (data.endDate < data.startDate) {
      discardUpload(req);
      return res.status(400).json({ message: "End date cannot be before the start date" });
    }

    const ad = await Advertisement.create({ ...data, image: "/uploads/ads/" + req.file.filename });
    res.status(201).json({ ...ad.toObject(), state: stateOf(ad) });
  } catch (err) {
    discardUpload(req);
    console.error("createAd:", err);
    res.status(500).json({ message: "Could not create advertisement" });
  }
};

// PUT /api/admin/ads/:id   (multipart/form-data, image optional)
exports.updateAd = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) { discardUpload(req); return res.status(400).json({ message: "Invalid ad id" }); }

    const ad = await Advertisement.findById(id);
    if (!ad) { discardUpload(req); return res.status(404).json({ message: "Advertisement not found" }); }

    const { error, data } = parseFields(req.body, false);
    if (error) { discardUpload(req); return res.status(400).json({ message: error }); }

    const start = data.startDate || ad.startDate;
    const end = data.endDate || ad.endDate;
    if (end < start) { discardUpload(req); return res.status(400).json({ message: "End date cannot be before the start date" }); }

    const oldImage = ad.image;
    ad.set(data);
    if (req.file) ad.image = "/uploads/ads/" + req.file.filename;
    await ad.save();
    if (req.file) removeFile(oldImage); // old banner no longer needed

    res.json({ ...ad.toObject(), state: stateOf(ad) });
  } catch (err) {
    discardUpload(req);
    console.error("updateAd:", err);
    res.status(500).json({ message: "Could not update advertisement" });
  }
};

// PATCH /api/admin/ads/:id/active   body: { isActive: true|false }   (pause / resume)
exports.setActive = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid ad id" });
    if (typeof req.body.isActive !== "boolean") return res.status(400).json({ message: "isActive must be true or false" });

    const ad = await Advertisement.findByIdAndUpdate(id, { isActive: req.body.isActive }, { new: true });
    if (!ad) return res.status(404).json({ message: "Advertisement not found" });
    res.json({ ...ad.toObject(), state: stateOf(ad) });
  } catch (err) {
    res.status(500).json({ message: "Could not update advertisement" });
  }
};

// DELETE /api/admin/ads/:id
exports.deleteAd = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid ad id" });
    const ad = await Advertisement.findByIdAndDelete(id);
    if (!ad) return res.status(404).json({ message: "Advertisement not found" });
    removeFile(ad.image);
    res.json({ message: "Advertisement deleted" });
  } catch (err) {
    res.status(500).json({ message: "Could not delete advertisement" });
  }
};
