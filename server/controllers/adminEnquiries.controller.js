// Enquiry Management (Module 31): admin MONITORS enquiries. Business owners answer them (Module 22).
//
// Assumed Enquiry schema (add `status` / `isSpam` if missing):
//   business: { type: ObjectId, ref: "Business" },
//   user:     { type: ObjectId, ref: "User" },          // optional (guest enquiries allowed)
//   name, phone, email, message: String,
//   status:   { type: String, enum: ["new","contacted","closed"], default: "new", index: true },  // owner updates this
//   isSpam:   { type: Boolean, default: false, index: true },
//   createdAt (timestamps: true)
const Enquiry = require("../models/Enquiry");
const Business = require("../models/Business");
const mongoose = require("mongoose");

const STATUSES = ["new", "contacted", "closed"];
const UNANSWERED_HOURS = 48; // keep same number in the React file
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const DATE_RX = /^\d{4}-\d{2}-\d{2}$/;
// JavaScript silently turns "2026-02-30" into 2 March, so check that the day really exists.
const isRealDay = (s) => {
  if (!DATE_RX.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
// Day boundaries are in Indian time, so results do not depend on the server's timezone. Invalid dates are ignored.
const parseDate = (value, endOfDay = false) => {
  if (!isRealDay(String(value || ""))) return null;
  return new Date(`${value}${endOfDay ? "T23:59:59.999" : "T00:00:00"}+05:30`);
};

// GET /api/admin/enquiries?search=&status=&from=YYYY-MM-DD&to=YYYY-MM-DD&spam=only&page=1&limit=10
exports.listEnquiries = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);

    const filter = { isSpam: req.query.spam === "only" ? true : { $ne: true } };
    if (STATUSES.includes(req.query.status)) filter.status = req.query.status;

    const from = parseDate(req.query.from);
    const to = parseDate(req.query.to, true);
    if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };

    const search = (req.query.search || "").trim();
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      const bizIds = (await Business.find({ name: rx }).limit(50).select("_id").lean()).map((b) => b._id);
      filter.$or = [{ name: rx }, { phone: rx }, { email: rx }, { message: rx }, { business: { $in: bizIds } }];
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekAgo = new Date(startOfToday.getTime() - 6 * 24 * 3600 * 1000);
    const staleBefore = new Date(now.getTime() - UNANSWERED_HOURS * 3600 * 1000);
    const notSpam = { isSpam: { $ne: true } };

    const [enquiries, total, all, today, week, unanswered, spam] = await Promise.all([
      Enquiry.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate({ path: "business", select: "name area owner", populate: { path: "owner", select: "name phone" } }),
      Enquiry.countDocuments(filter),
      Enquiry.countDocuments(notSpam),
      Enquiry.countDocuments({ ...notSpam, createdAt: { $gte: startOfToday } }),
      Enquiry.countDocuments({ ...notSpam, createdAt: { $gte: weekAgo } }),
      Enquiry.countDocuments({ ...notSpam, status: "new", createdAt: { $lte: staleBefore } }),
      Enquiry.countDocuments({ isSpam: true }),
    ]);

    res.json({
      enquiries, total, page, pages: Math.ceil(total / limit) || 1,
      stats: { total: all, today, week, unanswered, spam }, // overall numbers, not affected by filters
    });
  } catch (err) {
    console.error("listEnquiries:", err);
    res.status(500).json({ message: "Could not load enquiries" });
  }
};

// PATCH /api/admin/enquiries/:id/spam   body: { isSpam: true|false }
exports.setSpam = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid enquiry id" });
    if (typeof req.body.isSpam !== "boolean") return res.status(400).json({ message: "isSpam must be true or false" });

    const enquiry = await Enquiry.findByIdAndUpdate(id, { isSpam: req.body.isSpam }, { new: true });
    if (!enquiry) return res.status(404).json({ message: "Enquiry not found" });
    res.json(enquiry);
  } catch (err) {
    console.error("setSpam:", err);
    res.status(500).json({ message: "Could not update enquiry" });
  }
};
