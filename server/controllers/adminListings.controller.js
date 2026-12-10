// Listing Approval (Module 29). Uses the Business model.
//
// Add these fields to your Business schema (Mongoose drops unknown fields otherwise):
//   statusReason:  { type: String, default: "" },
//   reviewedBy:    { type: mongoose.Schema.Types.ObjectId, ref: "User" },
//   reviewedAt:    Date,
//   statusHistory: [{
//     status: String, reason: String, at: { type: Date, default: Date.now },
//     by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
//   }],
//   documents:     [{ type: String, name: String, url: String }],   // from Module 17 (verification)
const mongoose = require("mongoose");
const Business = require("../models/Business");

const STATUSES = ["pending", "approved", "rejected", "suspended"];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// action -> { from: allowed current statuses, to: new status, reasonRequired }
const ACTIONS = {
  approve: { from: ["pending", "rejected", "suspended"], to: "approved", reasonRequired: false },
  reject:  { from: ["pending"],                          to: "rejected", reasonRequired: true },
  suspend: { from: ["approved"],                         to: "suspended", reasonRequired: true },
};

// GET /api/admin/listings?status=pending&search=&page=1&limit=10
exports.listListings = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);
    const status = STATUSES.includes(req.query.status) ? req.query.status : "pending";
    const search = (req.query.search || "").trim();

    const filter = { status };
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ name: rx }, { phone: rx }, { area: rx }];
    }

    const [listings, total, countRows] = await Promise.all([
      Business.find(filter)
        // pending: oldest first (fair review queue); others: latest first
        .sort({ createdAt: status === "pending" ? 1 : -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("owner", "name email phone")
        .select("name category subcategory area phone status statusReason createdAt owner"),
      Business.countDocuments(filter),
      Business.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
    ]);

    const counts = { pending: 0, approved: 0, rejected: 0, suspended: 0 };
    countRows.forEach((r) => { if (r._id in counts) counts[r._id] = r.n; });

    res.json({ listings, total, page, pages: Math.ceil(total / limit) || 1, counts });
  } catch (err) {
    console.error("listListings:", err);
    res.status(500).json({ message: "Could not load listings" });
  }
};

// GET /api/admin/listings/:id  -> full details for review
exports.getListing = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid listing id" });
    const listing = await Business.findById(req.params.id)
      .populate("owner", "name email phone")
      .populate("statusHistory.by", "name");
    if (!listing) return res.status(404).json({ message: "Listing not found" });
    res.json(listing);
  } catch (err) {
    res.status(500).json({ message: "Could not load listing" });
  }
};

// PATCH /api/admin/listings/:id/status   body: { action: "approve"|"reject"|"suspend", reason? }
exports.changeListingStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid listing id" });

    const rule = Object.hasOwn(ACTIONS, req.body.action) ? ACTIONS[req.body.action] : null;
    if (!rule) return res.status(400).json({ message: "Unknown action" });

    const reason = (typeof req.body.reason === "string" ? req.body.reason : "").trim().slice(0, 500);
    if (rule.reasonRequired && !reason)
      return res.status(400).json({ message: `Please give a reason to ${req.body.action} this listing` });

    // Atomic: only update if the listing is still in an allowed state (protects against two admins clicking at once)
    const listing = await Business.findOneAndUpdate(
      { _id: id, status: { $in: rule.from } },
      {
        $set: { status: rule.to, statusReason: rule.reasonRequired ? reason : "", reviewedBy: req.user.id, reviewedAt: new Date() },
        $push: { statusHistory: { status: rule.to, reason, by: req.user.id, at: new Date() } },
      },
      { new: true }
    ).populate("owner", "name email phone");

    if (!listing) {
      const exists = await Business.findById(id).select("status");
      if (!exists) return res.status(404).json({ message: "Listing not found" });
      return res.status(409).json({
        message: `Cannot ${req.body.action} a listing that is ${exists.status}. Refresh the page, someone may have already reviewed it.`,
      });
    }

    // TODO (Module 37 - Notifications): tell listing.owner about the decision (email/SMS/WhatsApp), include `reason` for reject/suspend.
    // TODO (Module 40 - Audit logs): write an audit entry { admin: req.user.id, action, listing: id }.

    res.json(listing);
  } catch (err) {
    console.error("changeListingStatus:", err);
    res.status(500).json({ message: "Could not update listing status" });
  }
};
