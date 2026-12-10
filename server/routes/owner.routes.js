const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const { uploadDocuments, uploadBizPhotos, uploadBizLogo } = require("../middleware/upload");
const c = require("../controllers/owner.controller");

router.use(verifyToken, requireRole("business"));   // auth first, so strangers can never write files
router.get("/summary", c.summary);
router.get("/businesses", c.list);
router.post("/businesses", uploadDocuments, c.create);
router.get("/businesses/:id", c.get);
router.put("/businesses/:id", c.update);
router.put("/businesses/:id/hours", c.setHours);
router.put("/businesses/:id/services", c.setServices);
router.post("/businesses/:id/photos", uploadBizPhotos, c.addPhotos);
router.delete("/businesses/:id/photos", c.removePhoto);
router.post("/businesses/:id/logo", uploadBizLogo, c.setLogo);
router.post("/businesses/:id/documents", uploadDocuments, c.resubmit);
router.get("/leads", c.leads);
router.patch("/leads/:id", c.setLeadStatus);
router.get("/reviews", c.reviews);
router.post("/reviews/:id/reply", c.replyToReview);
router.get("/analytics", c.analytics);

module.exports = router;
