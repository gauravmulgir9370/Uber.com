const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const { getInsights } = require("../controllers/adminInsights.controller");

router.use(verifyToken, authorizeRoles("admin"));
router.get("/:key", getInsights);   // GET /api/admin/insights/users | businesses | categories | listings | reviews | enquiries | ads | subscriptions

module.exports = router;
