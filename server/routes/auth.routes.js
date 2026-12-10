const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const { verifyToken } = require("../middleware/auth");
const { login, me, register } = require("../controllers/auth.controller");

// Slows down password guessing: by default 10 attempts per 15 minutes per IP address.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LOGIN_RATE_LIMIT) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many login attempts. Please try again in 15 minutes." },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: Number(process.env.REGISTER_RATE_LIMIT) || 15, standardHeaders: true, legacyHeaders: false,
  message: { message: "Too many sign-ups from this network. Please try again later." },
});

router.post("/login", loginLimiter, login);
router.post("/register", registerLimiter, register);
router.get("/me", verifyToken, me);

module.exports = router;
