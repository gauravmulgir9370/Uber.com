// Assumes Business schema:
// { name, category, area, address, phone, email, description,
//   status: "pending"|"approved"|"rejected"|"suspended",
//   owner (ref User), isVerified, isFeatured, createdAt }
// NOTE: changing status (approve / reject / suspend) belongs to Module 29, not here.
const mongoose = require("mongoose");
const Business = require("../models/Business");

const STATUSES = ["pending", "approved", "rejected", "suspended"];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /api/admin/businesses?search=&status=&category=&area=&page=1&limit=10
exports.listBusinesses = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);
    const { search, status, category, area } = req.query;

    const filter = {};
    if (status && STATUSES.includes(status)) filter.status = status;
    if (category) filter.category = String(category);
    if (area) filter.area = String(area);
    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [{ name: rx }, { phone: rx }, { email: rx }];
    }

    const [businesses, total] = await Promise.all([
      Business.find(filter)
        .populate("owner", "name email phone")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Business.countDocuments(filter),
    ]);

    res.json({ businesses, total, page, pages: Math.ceil(total / limit) || 1 });
  } catch (err) {
    console.error("listBusinesses:", err);
    res.status(500).json({ message: "Could not load businesses" });
  }
};

// GET /api/admin/businesses/filters  -> values for the dropdowns
exports.getFilterOptions = async (req, res) => {
  try {
    const [categories, areas] = await Promise.all([
      Business.distinct("category"),
      Business.distinct("area"),
    ]);
    res.json({
      categories: categories.filter(Boolean).sort(),
      areas: areas.filter(Boolean).sort(),
    });
  } catch (err) {
    res.status(500).json({ message: "Could not load filters" });
  }
};

// GET /api/admin/businesses/:id
exports.getBusiness = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid business id" });
    const business = await Business.findById(req.params.id).populate("owner", "name email phone");
    if (!business) return res.status(404).json({ message: "Business not found" });
    res.json(business);
  } catch (err) {
    res.status(500).json({ message: "Could not load business" });
  }
};

// PUT /api/admin/businesses/:id  (only these fields are editable here)
exports.updateBusiness = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid business id" });

    const update = {};
    ["name", "category", "area", "address", "phone", "email", "description"].forEach((f) => {
      if (typeof req.body[f] === "string") update[f] = req.body[f].trim();
    });
    if (update.name === "") return res.status(400).json({ message: "Business name is required" });
    if (typeof req.body.isFeatured === "boolean") update.isFeatured = req.body.isFeatured;

    const business = await Business.findByIdAndUpdate(id, update, { new: true, runValidators: true })
      .populate("owner", "name email phone");
    if (!business) return res.status(404).json({ message: "Business not found" });
    res.json(business);
  } catch (err) {
    console.error("updateBusiness:", err);
    res.status(500).json({ message: "Could not update business" });
  }
};

// DELETE /api/admin/businesses/:id
exports.deleteBusiness = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid business id" });
    const business = await Business.findByIdAndDelete(id);
    if (!business) return res.status(404).json({ message: "Business not found" });
    // TODO: also remove/archive this business's enquiries, reviews, media once those modules exist
    res.json({ message: "Business deleted" });
  } catch (err) {
    res.status(500).json({ message: "Could not delete business" });
  }
};
