// TEMPORARY LOGIN so the admin panel can run on its own.
// When connecting to the team project, you may delete this file and the /api/auth route and use the team's
// login instead, as long as it issues a JWT signed with the same JWT_SECRET and payload { id, role }.
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");

// Compared when the email is unknown, so "wrong email" and "wrong password" take the same time.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, phone: u.phone, role: u.role });

// POST /api/auth/login   body: { email, password }
exports.login = async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!email || !password) return res.status(400).json({ message: "Email and password are required" });

    const user = await User.findOne({ email }).select("+password");
    const ok = await bcrypt.compare(password, user?.password || DUMMY_HASH);
    if (!user || !user.password || !ok) return res.status(401).json({ message: "Invalid email or password" });
    if (user.isBlocked) return res.status(403).json({ message: "Your account is blocked. Contact support." });

    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: process.env.JWT_EXPIRES_IN || "8h",
    });
    res.json({ token, user: publicUser(user) });
  } catch (err) {
    console.error("login:", err);
    res.status(500).json({ message: "Could not log in" });
  }
};

// GET /api/auth/me  -> used by the React app on page refresh to check the saved token
exports.me = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user || user.isBlocked) return res.status(401).json({ message: "Session is no longer valid" });
    res.json(publicUser(user));
  } catch {
    res.status(401).json({ message: "Session is no longer valid" });
  }
};

// POST /api/auth/register   body { name, email, phone, password, role: "customer" | "business" }
// Anyone can sign up as a customer or a business owner. Admin and staff accounts can NEVER be created here.
const v = require("../utils/validators");
exports.register = async (req, res) => {
  try {
    const name = v.text(req.body.name, 80), email = v.text(req.body.email, 120).toLowerCase(), phone = v.normalizePhone(req.body.phone);
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const role = req.body.role === "business" ? "business" : "customer";
    if (name.length < 2) return res.status(400).json({ message: "Please enter your name" });
    if (!v.isEmail(email)) return res.status(400).json({ message: "Please enter a valid email address" });
    if (!v.isMobile(phone)) return res.status(400).json({ message: "Please enter a valid 10-digit mobile number" });
    if (password.length < 8 || password.length > 72 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
      return res.status(400).json({ message: "Password must be 8 to 72 characters with at least one letter and one number" });
    if (await User.exists({ email })) return res.status(409).json({ message: "An account with this email already exists. Please log in." });
    let user;
    try {
      user = await User.create({ name, email, phone, role, password: await bcrypt.hash(password, 10) });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ message: "An account with this email already exists. Please log in." });
      throw err;
    }
    // TODO (Mobile OTP): the PDF asks for mobile OTP verification; connect an SMS service before going live.
    const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { algorithm: "HS256", expiresIn: process.env.JWT_EXPIRES_IN || "8h" });
    res.status(201).json({ token, user: publicUser(user) });
  } catch (err) { console.error("register:", err); res.status(500).json({ message: "Could not create your account" }); }
};
