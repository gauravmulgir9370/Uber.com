const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const c = require("../controllers/adminEnquiries.controller");

router.use(verifyToken, authorizeRoles("admin"));

router.get("/", c.listEnquiries);
router.patch("/:id/spam", c.setSpam);

module.exports = router;
