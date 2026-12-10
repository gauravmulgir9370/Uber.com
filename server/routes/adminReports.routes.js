const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const c = require("../controllers/adminReports.controller");

router.use(verifyToken, authorizeRoles("admin"));

router.get("/business", c.businessReport);
router.get("/users", c.userReport);
router.get("/revenue", c.revenueReport);
router.get("/export", c.exportReport);

module.exports = router;
