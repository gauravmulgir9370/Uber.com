const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const c = require("../controllers/adminReviews.controller");

router.use(verifyToken, authorizeRoles("admin"));

router.get("/", c.listReviews);
router.patch("/:id/moderate", c.moderateReview);

module.exports = router;
