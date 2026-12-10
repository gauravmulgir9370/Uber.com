const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");

// 1) Token check:  Authorization: Bearer <token>   (token payload = { id, role })
exports.verifyToken = (req, res, next) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.split(" ")[1] : null;
  if (!token) return res.status(401).json({ message: "Login required" });

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired token" });
  }
};

// 2) RBAC from the token: authorizeRoles("admin")
exports.authorizeRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user?.role)) {
    return res.status(403).json({ message: "Access denied" });
  }
  next();
};

// 3) Live check against the database. A token stays valid for hours, so without this a user who was
//    blocked or demoted would keep admin access until the token expires. One cheap query per request.
exports.requireActiveAdmin = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.user?.id)) return res.status(401).json({ message: "Invalid session" });
    const user = await User.findById(req.user.id).select("role isBlocked");
    if (!user || user.role !== "admin" || user.isBlocked) {
      return res.status(403).json({ message: "Admin access required", code: "NOT_ADMIN" });
    }
    next();
  } catch (err) {
    console.error("requireActiveAdmin:", err);
    res.status(500).json({ message: "Could not verify your session" });
  }
};

// ---------- gates for the public site ----------
// Attaches req.user when a valid token is sent, but never blocks (used to show "saved" hearts to logged-in visitors).
exports.optionalAuth = (req, res, next) => {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    try { req.user = jwt.verify(header.split(" ")[1], process.env.JWT_SECRET, { algorithms: ["HS256"] }); } catch { /* treated as logged out */ }
  }
  next();
};

// Logged in, not blocked, and one of the given roles. Checked in the database on every call, like the admin gate.
exports.requireRole = (...roles) => async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.user?.id)) return res.status(401).json({ message: "Please log in" });
    const user = await User.findById(req.user.id).select("name email phone role isBlocked");
    if (!user || user.isBlocked) return res.status(401).json({ message: "Please log in again", code: "SESSION_ENDED" });
    if (!roles.includes(user.role)) return res.status(403).json({ message: "This page is not available for your account type" });
    req.account = user;
    next();
  } catch (err) {
    console.error("requireRole:", err);
    res.status(500).json({ message: "Could not verify your session" });
  }
};
