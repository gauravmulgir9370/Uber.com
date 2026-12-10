// Things a logged-in customer can do: review, save businesses, see their own enquiries and reviews.
const mongoose = require("mongoose");
const Business = require("../models/Business");
const Review = require("../models/Review");
const Enquiry = require("../models/Enquiry");
const Wishlist = require("../models/Wishlist");
const User = require("../models/User");
const v = require("../utils/validators");
const { _card: card, _CARD_FIELDS: FIELDS } = require("./public.controller");

// POST /api/customer/businesses/:slug/reviews   body { rating, comment }
exports.createReview = async (req, res) => {
  try {
    const b = await Business.findOne({ slug: v.text(String(req.params.slug), 90), status: "approved" }).select("_id owner");
    if (!b) return res.status(404).json({ message: "This business was not found" });
    if (String(b.owner) === String(req.account._id)) return res.status(403).json({ message: "You cannot review your own business" });
    const rating = Number(req.body.rating), comment = v.text(req.body.comment, 1000);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: "Please choose a rating from 1 to 5 stars" });
    if (comment.length < 10) return res.status(400).json({ message: "Please write at least 10 characters in your review" });
    try {
      await Review.create({ business: b._id, user: req.account._id, rating, comment, status: "pending" });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ message: "You have already reviewed this business" });
      throw err;
    }
    res.status(201).json({ ok: true, message: "Thank you! Your review will appear after it is checked." });
  } catch (err) { console.error("createReview:", err); res.status(500).json({ message: "Could not save your review" }); }
};

// GET /api/customer/wishlist
exports.wishlist = async (req, res) => {
  try {
    const rows = await Wishlist.find({ user: req.account._id }).sort({ createdAt: -1 }).limit(200).populate({ path: "business", match: { status: "approved" }, select: FIELDS }).lean();
    const list = rows.map((r) => r.business).filter(Boolean);
    const ctx = { featured: new Set(), wish: new Set(list.map((b) => String(b._id))) };
    res.json({ results: list.map((b) => card(b, ctx)) });
  } catch (err) { res.status(500).json({ message: "Could not load your saved businesses" }); }
};

// PUT /api/customer/wishlist/:businessId   and   DELETE (both safe to repeat)
exports.saveBusiness = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.businessId)) return res.status(400).json({ message: "Invalid business" });
    if (!(await Business.exists({ _id: req.params.businessId, status: "approved" }))) return res.status(404).json({ message: "This business was not found" });
    if ((await Wishlist.countDocuments({ user: req.account._id })) >= 200) return res.status(400).json({ message: "Your saved list is full (200 businesses)" });
    await Wishlist.updateOne({ user: req.account._id, business: req.params.businessId }, { $setOnInsert: { user: req.account._id, business: req.params.businessId } }, { upsert: true });
    res.json({ saved: true });
  } catch (err) { res.status(500).json({ message: "Could not save this business" }); }
};
exports.unsaveBusiness = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.businessId)) return res.status(400).json({ message: "Invalid business" });
  await Wishlist.deleteOne({ user: req.account._id, business: req.params.businessId });
  res.json({ saved: false });
};

// GET /api/customer/enquiries
exports.myEnquiries = async (req, res) => {
  const rows = await Enquiry.find({ user: req.account._id }).sort({ createdAt: -1 }).limit(100).populate("business", "name slug area").select("message status createdAt business").lean();
  res.json({ enquiries: rows });
};

// GET /api/customer/reviews
exports.myReviews = async (req, res) => {
  const rows = await Review.find({ user: req.account._id }).sort({ createdAt: -1 }).limit(100).populate("business", "name slug").select("rating comment status moderationReason reply createdAt business").lean();
  res.json({ reviews: rows.map((r) => ({ ...r, moderationReason: r.status === "removed" ? r.moderationReason : undefined })) });
};

// PUT /api/customer/profile   body { name, phone }
exports.updateProfile = async (req, res) => {
  const name = v.text(req.body.name, 80), phone = v.normalizePhone(req.body.phone);
  if (name.length < 2) return res.status(400).json({ message: "Please enter your name" });
  if (phone && !v.isMobile(phone)) return res.status(400).json({ message: "Please enter a valid 10-digit mobile number" });
  const u = await User.findByIdAndUpdate(req.account._id, { name, phone }, { new: true }).select("name email phone role");
  res.json({ id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role });
};
