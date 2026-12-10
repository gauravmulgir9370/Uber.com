// One place that connects all 10 Admin Panel modules.  app.js mounts this file at /api/admin.
const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const { verifyToken, requireActiveAdmin } = require("../middleware/auth");

// Everything below needs: a valid token + a user who is (right now) an active admin.
router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.ADMIN_RATE_LIMIT) || 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many requests. Please slow down." },
  })
);

// If a query value is repeated (?status=a&status=b) keep only the last one, so controllers always get a plain string.
router.use((req, res, next) => {
  for (const key of Object.keys(req.query)) {
    const v = req.query[key];
    if (Array.isArray(v)) req.query[key] = v[v.length - 1];
  }
  next();
});

router.use(verifyToken, requireActiveAdmin);

// Verification documents uploaded by business owners. Only a logged-in admin can open them.
const fs = require("fs");
const path = require("path");
const { PRIVATE_DIR_DOCS } = require("../middleware/upload");
const TYPES = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
router.get("/documents/:file", (req, res) => {
  const m = /^([0-9a-f]{24})\.(pdf|jpg|png|webp)$/.exec(req.params.file);
  if (!m) return res.status(400).json({ message: "Invalid document" });
  const full = path.join(PRIVATE_DIR_DOCS, req.params.file);
  if (!fs.existsSync(full)) return res.status(404).json({ message: "Document not found" });
  res.setHeader("Content-Type", TYPES[m[2]]);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("Cache-Control", "private, no-store");
  fs.createReadStream(full).pipe(res);
});

router.use(require("./adminDashboard.routes"));                     // 25  GET /dashboard
router.use("/users", require("./adminUsers.routes"));               // 26
router.use("/businesses", require("./adminBusinesses.routes"));     // 27
router.use("/categories", require("./adminCategories.routes"));     // 28
router.use("/listings", require("./adminListings.routes"));         // 29
router.use("/reviews", require("./adminReviews.routes"));           // 30
router.use("/enquiries", require("./adminEnquiries.routes"));       // 31
router.use("/ads", require("./adminAds.routes"));                   // 32
router.use("/subscriptions", require("./adminSubscriptions.routes")); // 33
router.use("/reports", require("./adminReports.routes"));           // 34
router.use("/insights", require("./adminInsights.routes"));         // KPI strips for every module

module.exports = router;
