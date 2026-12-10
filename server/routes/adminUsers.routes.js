const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const c = require("../controllers/adminUsers.controller");

router.use(verifyToken, authorizeRoles("admin"));

router.get("/", c.listUsers);
router.get("/:id", c.getUser);
router.put("/:id", c.updateUser);
router.patch("/:id/block", c.setBlockStatus);

module.exports = router;
