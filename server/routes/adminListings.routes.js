const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const c = require("../controllers/adminListings.controller");

router.use(verifyToken, authorizeRoles("admin"));

router.get("/", c.listListings);
router.get("/:id", c.getListing);
router.patch("/:id/status", c.changeListingStatus);

module.exports = router;
