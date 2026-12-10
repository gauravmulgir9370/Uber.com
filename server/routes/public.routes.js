const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const { optionalAuth } = require("../middleware/auth");
const c = require("../controllers/public.controller");

const limiter = (windowMin, limit, message) => rateLimit({ windowMs: windowMin * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, message: { message } });
const general = limiter(1, Number(process.env.PUBLIC_RATE_LIMIT) || 240, "Too many requests. Please slow down.");
const contactLimit = limiter(10, Number(process.env.CONTACT_RATE_LIMIT) || 40, "You have viewed many contact numbers. Please try again in a few minutes.");
const enquiryLimit = limiter(60, Number(process.env.ENQUIRY_RATE_LIMIT) || 8, "You have sent many enquiries. Please try again later.");

router.use(general, optionalAuth);
router.get("/config", c.config);
router.get("/home", c.home);
router.get("/categories", c.categories);
router.get("/suggest", c.suggest);
router.get("/search", c.search);
router.get("/businesses/:slug", c.detail);
router.post("/businesses/:slug/events", c.event);
router.post("/businesses/:slug/contact", contactLimit, c.contact);
router.post("/businesses/:slug/enquiries", enquiryLimit, c.enquire);
router.get("/businesses/:slug/reviews", c.reviews);
router.get("/businesses/:slug/similar", c.similar);

module.exports = router;
