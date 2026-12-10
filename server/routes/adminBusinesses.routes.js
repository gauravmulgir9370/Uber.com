const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const c = require("../controllers/adminBusinesses.controller");

router.use(verifyToken, authorizeRoles("admin"));

router.get("/filters", c.getFilterOptions); // keep BEFORE "/:id"
router.get("/", c.listBusinesses);
router.get("/:id", c.getBusiness);
router.put("/:id", c.updateBusiness);
router.delete("/:id", c.deleteBusiness);

module.exports = router;
