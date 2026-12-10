const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const c = require("../controllers/customer.controller");

// customers and business owners may both review other businesses and save favourites
router.use(verifyToken, requireRole("customer", "business"));
router.post("/businesses/:slug/reviews", c.createReview);
router.get("/wishlist", c.wishlist);
router.put("/wishlist/:businessId", c.saveBusiness);
router.delete("/wishlist/:businessId", c.unsaveBusiness);
router.get("/enquiries", c.myEnquiries);
router.get("/reviews", c.myReviews);
router.put("/profile", c.updateProfile);

module.exports = router;
