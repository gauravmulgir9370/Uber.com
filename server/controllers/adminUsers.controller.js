// Assumes User schema: { name, email, phone, role, isBlocked, blockedReason, createdAt }
const mongoose = require("mongoose");
const User = require("../models/User");

const ROLES = ["customer", "business", "staff", "admin"];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// GET /api/admin/users?search=&role=&status=&page=1&limit=10
exports.listUsers = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);
    const { search, role, status } = req.query;

    const filter = {};
    if (role && ROLES.includes(role)) filter.role = role;
    if (status === "blocked") filter.isBlocked = true;
    if (status === "active") filter.isBlocked = { $ne: true };
    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
    }

    const [users, total] = await Promise.all([
      User.find(filter)
        .select("-password -otp -otpExpiry")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      User.countDocuments(filter),
    ]);

    res.json({ users, total, page, pages: Math.ceil(total / limit) || 1 });
  } catch (err) {
    console.error("listUsers:", err);
    res.status(500).json({ message: "Could not load users" });
  }
};

// GET /api/admin/users/:id
exports.getUser = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid user id" });
    const user = await User.findById(req.params.id).select("-password -otp -otpExpiry");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: "Could not load user" });
  }
};

// PUT /api/admin/users/:id   (only these fields can be edited)
exports.updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid user id" });

    const update = {};
    ["name", "email", "phone"].forEach((f) => {
      if (typeof req.body[f] === "string") update[f] = req.body[f].trim();
    });

    if (req.body.role !== undefined) {
      if (!ROLES.includes(req.body.role)) return res.status(400).json({ message: "Invalid role" });
      if (id === req.user.id && req.body.role !== "admin")
        return res.status(400).json({ message: "You cannot remove your own admin role" });
      update.role = req.body.role;
    }

    if (update.email) {
      const clash = await User.findOne({ email: update.email, _id: { $ne: id } });
      if (clash) return res.status(409).json({ message: "This email is already used by another user" });
    }

    const user = await User.findByIdAndUpdate(id, update, { new: true, runValidators: true })
      .select("-password -otp -otpExpiry");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json(user);
  } catch (err) {
    console.error("updateUser:", err);
    res.status(500).json({ message: "Could not update user" });
  }
};

// PATCH /api/admin/users/:id/block   body: { block: true|false, reason? }
exports.setBlockStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid user id" });
    if (id === req.user.id) return res.status(400).json({ message: "You cannot block your own account" });

    const block = Boolean(req.body.block);
    const user = await User.findByIdAndUpdate(
      id,
      { isBlocked: block, blockedReason: block ? (typeof req.body.reason === "string" ? req.body.reason : "").trim() : "" },
      { new: true }
    ).select("-password -otp -otpExpiry");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: "Could not change block status" });
  }
};
