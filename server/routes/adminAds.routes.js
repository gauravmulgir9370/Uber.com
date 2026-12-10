const router = require("express").Router();
const { verifyToken, authorizeRoles } = require("../middleware/auth");
const { uploadAdImage } = require("../middleware/upload");
const c = require("../controllers/adminAds.controller");

// auth runs BEFORE upload, so anonymous users can never write files to the server
router.use(verifyToken, authorizeRoles("admin"));

router.get("/", c.listAds);
router.post("/", uploadAdImage, c.createAd);
router.put("/:id", uploadAdImage, c.updateAd);
router.patch("/:id/active", c.setActive);
router.delete("/:id", c.deleteAd);

module.exports = router;
