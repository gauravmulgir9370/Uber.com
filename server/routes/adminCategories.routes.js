const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const c = require("../controllers/adminCategories.controller");

router.use(verifyToken, authorizeRoles("admin"));

router.get("/", c.listCategories);
router.post("/", c.createCategory);
router.put("/:id", c.updateCategory);
router.delete("/:id", c.deleteCategory);

module.exports = router;
