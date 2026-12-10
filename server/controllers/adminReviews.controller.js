// Review Management (Module 30).
//
// Assumed Review schema (add the moderation fields if missing):
//   business:   { type: ObjectId, ref: "Business" },
//   user:       { type: ObjectId, ref: "User" },
//   rating:     { type: Number, min: 1, max: 5 },
//   comment:    String,
//   photos:     [String],                                   // image URLs
//   status:     { type: String, enum: ["pending","approved","removed"], default: "pending", index: true },
//   reports:    [{ by: { type: ObjectId, ref: "User" }, reason: String, at: { type: Date, default: Date.now } }],
//   reportCount:{ type: Number, default: 0 },               // keep in sync when a user reports (reportCount = reports.length)
//   moderationReason: { type: String, default: "" },
//   moderatedBy: { type: ObjectId, ref: "User" },
//   moderatedAt: Date,
//   moderationLog: [{ action: String, reason: String, by: { type: ObjectId, ref: "User" }, at: { type: Date, default: Date.now } }],
//
// Business should have: averageRating (Number), reviewCount (Number)  -> rename below if yours differ.
const mongoose = require("mongoose");
const Review = require("../models/Review");
const Business = require("../models/Business");

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const TAB_FILTERS = {
  pending:  { status: "pending" },
  reported: { reportCount: { $gt: 0 }, status: { $ne: "removed" } },
  approved: { status: "approved" },
  removed:  { status: "removed" },
};

// action -> rule. `filter` = condition the review must match right now (makes the update atomic)
const ACTIONS = {
  approve: { filter: { status: { $in: ["pending", "removed"] } }, set: { status: "approved" }, reasonRequired: false },
  remove:  { filter: { status: { $in: ["pending", "approved"] } }, set: { status: "removed" }, reasonRequired: true },
  // keep the review, throw away the reports against it
  dismiss: { filter: { status: { $ne: "removed" }, reportCount: { $gt: 0 } }, set: { reports: [], reportCount: 0 }, reasonRequired: false },
};

// Public rating should only count approved reviews, so recalc after every approve/remove.
const recalcBusinessRating = async (businessId) => {
  try {
    const id = new mongoose.Types.ObjectId(String(businessId));
    const [row] = await Review.aggregate([
      { $match: { business: id, status: "approved" } },
      { $group: { _id: null, avg: { $avg: "$rating" }, n: { $sum: 1 } } },
    ]);
    await Business.findByIdAndUpdate(id, {
      averageRating: row ? Math.round(row.avg * 10) / 10 : 0,
      reviewCount: row ? row.n : 0,
    });
  } catch (err) {
    console.error("recalcBusinessRating:", err); // not fatal: the moderation itself already succeeded
  }
};

// GET /api/admin/reviews?tab=pending&rating=&search=&page=1&limit=10
exports.listReviews = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);
    const tab = Object.hasOwn(TAB_FILTERS, req.query.tab) ? req.query.tab : "pending";

    const filter = { ...TAB_FILTERS[tab] };
    const rating = parseInt(req.query.rating);
    if (rating >= 1 && rating <= 5) filter.rating = rating;
    const search = (req.query.search || "").trim();
    if (search) filter.comment = new RegExp(escapeRegex(search), "i");

    const sort =
      tab === "reported" ? { reportCount: -1, createdAt: -1 }
      : tab === "pending" ? { createdAt: 1 }          // oldest first
      : { createdAt: -1 };

    const [reviews, total, pending, reported, approved, removed] = await Promise.all([
      Review.find(filter)
        .sort(sort).skip((page - 1) * limit).limit(limit)
        .populate("user", "name")
        .populate("business", "name area")
        .populate("reports.by", "name"),
      Review.countDocuments(filter),
      Review.countDocuments(TAB_FILTERS.pending),
      Review.countDocuments(TAB_FILTERS.reported),
      Review.countDocuments(TAB_FILTERS.approved),
      Review.countDocuments(TAB_FILTERS.removed),
    ]);

    res.json({
      reviews, total, page, pages: Math.ceil(total / limit) || 1,
      counts: { pending, reported, approved, removed },
    });
  } catch (err) {
    console.error("listReviews:", err);
    res.status(500).json({ message: "Could not load reviews" });
  }
};

// PATCH /api/admin/reviews/:id/moderate   body: { action: "approve"|"remove"|"dismiss", reason? }
exports.moderateReview = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid review id" });

    const action = req.body.action;
    const rule = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
    if (!rule) return res.status(400).json({ message: "Unknown action" });

    const reason = (typeof req.body.reason === "string" ? req.body.reason : "").trim().slice(0, 500);
    if (rule.reasonRequired && !reason)
      return res.status(400).json({ message: "Please give a reason for removing this review" });

    const review = await Review.findOneAndUpdate(
      { _id: id, ...rule.filter },
      {
        $set: {
          ...rule.set,
          moderationReason: action === "remove" ? reason : "",
          moderatedBy: req.user.id,
          moderatedAt: new Date(),
        },
        $push: { moderationLog: { action, reason, by: req.user.id, at: new Date() } },
      },
      { new: true }
    ).populate("user", "name").populate("business", "name area");

    if (!review) {
      const exists = await Review.findById(id).select("status reportCount");
      if (!exists) return res.status(404).json({ message: "Review not found" });
      return res.status(409).json({
        message: "This review was already handled or can't take that action. Refresh the page and check its current status.",
      });
    }

    if (action !== "dismiss") await recalcBusinessRating(review.business?._id || review.business);

    // TODO (Module 37 - Notifications): when a review is removed, tell the reviewer why (reason).
    // TODO (Module 40 - Audit logs): write an audit entry { admin: req.user.id, action, review: id }.

    res.json(review);
  } catch (err) {
    console.error("moderateReview:", err);
    res.status(500).json({ message: "Could not update review" });
  }
};
