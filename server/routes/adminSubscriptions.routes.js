const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const c = require("../controllers/adminSubscriptions.controller");

router.use(verifyToken, authorizeRoles("admin"));

// plans (static paths first, so "/plans" is never read as an :id)
router.get("/plans", c.listPlans);
router.post("/plans", c.createPlan);
router.put("/plans/:id", c.updatePlan);
router.patch("/plans/:id/active", c.setPlanActive);
router.delete("/plans/:id", c.deletePlan);

// subscriptions / payments / renewals
router.get("/business-search", c.searchBusinesses);
router.get("/", c.listSubscriptions);
router.post("/", c.createSubscription);
router.patch("/:id/cancel", c.cancelSubscription);

module.exports = router;
