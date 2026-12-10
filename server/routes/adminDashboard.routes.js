const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const { getDashboardStats } = require("../controllers/adminDashboard.controller");

// GET /api/admin/dashboard
router.get("/dashboard", verifyToken, authorizeRoles("admin"), getDashboardStats);

module.exports = router;
