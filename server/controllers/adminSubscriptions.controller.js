// Subscription Management (Module 33): plans, subscriptions/payments and renewals.
// Online payment itself (gateway, invoices, refunds) belongs to Module 38; here admin can also record offline payments.
const mongoose = require("mongoose");
const Plan = require("../models/Plan");
const Subscription = require("../models/Subscription");
const Business = require("../models/Business");

const DAY = 24 * 3600 * 1000;
const EXPIRING_DAYS = 7; // keep same number in the React file
const PAYMENT_MODES = ["cash", "upi", "bank_transfer", "online", "free"];
const MAX_AMOUNT = 10000000;

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const money = (n) => Math.round(n * 100) / 100;

// ---------- subscription state (computed) ----------
const stateOf = (s, now = new Date()) => {
  if (s.status === "cancelled") return "cancelled";
  if (s.endDate < now) return "expired";
  if (s.endDate - now <= EXPIRING_DAYS * DAY) return "expiring";
  return "active";
};

const stateFilter = (state, now) => {
  const soon = new Date(now.getTime() + EXPIRING_DAYS * DAY);
  switch (state) {
    case "active":    return { status: "active", endDate: { $gte: now } };               // includes expiring
    case "expiring":  return { status: "active", endDate: { $gte: now, $lte: soon } };
    case "expired":   return { status: "active", endDate: { $lt: now } };
    case "cancelled": return { status: "cancelled" };
    default:          return {};
  }
};

// ======================= PLANS =======================

const parsePlan = (body, requireAll) => {
  const data = {};

  if (body.name !== undefined || requireAll) {
    const name = String(body.name || "").trim();
    if (!name) return { error: "Plan name is required" };
    if (name.length > 40) return { error: "Plan name can be at most 40 characters" };
    data.name = name;
  }
  if (body.description !== undefined) data.description = String(body.description).trim().slice(0, 200);

  if (body.price !== undefined || requireAll) {
    const price = Number(body.price);
    if (body.price === "" || body.price === null || !Number.isFinite(price) || price < 0 || price > MAX_AMOUNT)
      return { error: "Price must be a number from 0 to 1,00,00,000" };
    data.price = money(price);
  }
  if (body.durationDays !== undefined || requireAll) {
    const d = Number(body.durationDays);
    if (!Number.isInteger(d) || d < 1 || d > 3650) return { error: "Duration must be a whole number of days, from 1 to 3650" };
    data.durationDays = d;
  }
  if (body.features !== undefined) {
    if (!Array.isArray(body.features)) return { error: "Features must be a list" };
    const list = body.features.map((f) => String(f).trim()).filter(Boolean);
    if (list.length > 10) return { error: "Add at most 10 features" };
    if (list.some((f) => f.length > 80)) return { error: "Each feature can be at most 80 characters" };
    data.features = list;
  }
  if (body.featuredListing !== undefined) data.featuredListing = body.featuredListing === true;
  if (body.isActive !== undefined) data.isActive = body.isActive === true;

  return { data };
};

const planNameTaken = (name, excludeId) =>
  Plan.exists({ name: new RegExp(`^${escapeRegex(name)}$`, "i"), ...(excludeId && { _id: { $ne: excludeId } }) });

// GET /api/admin/subscriptions/plans
exports.listPlans = async (req, res) => {
  try {
    const now = new Date();
    const [plans, active] = await Promise.all([
      Plan.find().sort({ price: 1, createdAt: 1 }).lean(),
      Subscription.aggregate([
        { $match: { status: "active", endDate: { $gte: now } } },
        { $group: { _id: "$plan", n: { $sum: 1 } } },
      ]),
    ]);
    const counts = Object.fromEntries(active.map((a) => [String(a._id), a.n]));
    res.json({ plans: plans.map((p) => ({ ...p, activeSubscribers: counts[String(p._id)] || 0 })) });
  } catch (err) {
    console.error("listPlans:", err);
    res.status(500).json({ message: "Could not load plans" });
  }
};

// POST /api/admin/subscriptions/plans
exports.createPlan = async (req, res) => {
  try {
    const { error, data } = parsePlan(req.body, true);
    if (error) return res.status(400).json({ message: error });
    if (await planNameTaken(data.name)) return res.status(409).json({ message: "A plan with this name already exists" });
    res.status(201).json(await Plan.create(data));
  } catch (err) {
    console.error("createPlan:", err);
    res.status(500).json({ message: "Could not create plan" });
  }
};

// PUT /api/admin/subscriptions/plans/:id   (existing subscriptions keep the price/duration they were bought with)
exports.updatePlan = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid plan id" });
    const { error, data } = parsePlan(req.body, false);
    if (error) return res.status(400).json({ message: error });
    if (data.name && (await planNameTaken(data.name, id))) return res.status(409).json({ message: "A plan with this name already exists" });

    const plan = await Plan.findByIdAndUpdate(id, data, { new: true, runValidators: true });
    if (!plan) return res.status(404).json({ message: "Plan not found" });
    res.json(plan);
  } catch (err) {
    console.error("updatePlan:", err);
    res.status(500).json({ message: "Could not update plan" });
  }
};

// PATCH /api/admin/subscriptions/plans/:id/active   body: { isActive: true|false }
exports.setPlanActive = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid plan id" });
    if (typeof req.body.isActive !== "boolean") return res.status(400).json({ message: "isActive must be true or false" });
    const plan = await Plan.findByIdAndUpdate(id, { isActive: req.body.isActive }, { new: true });
    if (!plan) return res.status(404).json({ message: "Plan not found" });
    res.json(plan);
  } catch (err) {
    res.status(500).json({ message: "Could not update plan" });
  }
};

// DELETE /api/admin/subscriptions/plans/:id
exports.deletePlan = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid plan id" });
    const used = await Subscription.countDocuments({ plan: id });
    if (used > 0)
      return res.status(400).json({ message: `${used} subscription record${used === 1 ? "" : "s"} use this plan, so it cannot be deleted. Deactivate it instead.` });
    const plan = await Plan.findByIdAndDelete(id);
    if (!plan) return res.status(404).json({ message: "Plan not found" });
    res.json({ message: "Plan deleted" });
  } catch (err) {
    res.status(500).json({ message: "Could not delete plan" });
  }
};

// ======================= SUBSCRIPTIONS =======================

// GET /api/admin/subscriptions?state=&search=&page=1&limit=10
exports.listSubscriptions = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const filter = { ...stateFilter(req.query.state, now) };
    const search = (req.query.search || "").trim();
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      const ids = (await Business.find({ name: rx }).limit(50).select("_id").lean()).map((b) => b._id);
      filter.$or = [{ business: { $in: ids } }, { planName: rx }, { paymentRef: rx }];
    }

    const [subs, total, all, active, expiring, expired, cancelled, revenue] = await Promise.all([
      Subscription.find(filter)
        .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
        .populate("business", "name area phone"),
      Subscription.countDocuments(filter),
      Subscription.countDocuments(),
      Subscription.countDocuments(stateFilter("active", now)),
      Subscription.countDocuments(stateFilter("expiring", now)),
      Subscription.countDocuments(stateFilter("expired", now)),
      Subscription.countDocuments(stateFilter("cancelled", now)),
      Subscription.aggregate([
        { $match: { status: "active", createdAt: { $gte: monthStart } } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
    ]);

    res.json({
      subscriptions: subs.map((s) => ({ ...s.toObject(), state: stateOf(s, now) })),
      total, page, pages: Math.ceil(total / limit) || 1,
      counts: { all, active, expiring, expired, cancelled },
      revenueThisMonth: revenue[0]?.total || 0,
    });
  } catch (err) {
    console.error("listSubscriptions:", err);
    res.status(500).json({ message: "Could not load subscriptions" });
  }
};

// GET /api/admin/subscriptions/business-search?q=   (typeahead for the "add subscription" form)
exports.searchBusinesses = async (req, res) => {
  try {
    const q = (req.query.q || "").trim();
    if (q.length < 2) return res.json({ businesses: [] });
    const businesses = await Business.find({ status: "approved", name: new RegExp(escapeRegex(q), "i") })
      .limit(8).select("name area").lean();
    res.json({ businesses });
  } catch (err) {
    res.status(500).json({ message: "Could not search businesses" });
  }
};

// POST /api/admin/subscriptions   body: { businessId, planId, amount?, paymentMode, paymentRef? }
// If the business already has a running plan, the new one starts when that one ends (renewal).
exports.createSubscription = async (req, res) => {
  try {
    const { businessId, planId, paymentMode } = req.body;
    if (!mongoose.isValidObjectId(businessId)) return res.status(400).json({ message: "Please choose a business" });
    if (!mongoose.isValidObjectId(planId)) return res.status(400).json({ message: "Please choose a plan" });
    if (!PAYMENT_MODES.includes(paymentMode)) return res.status(400).json({ message: "Please choose how it was paid" });

    const [business, plan] = await Promise.all([Business.findById(businessId).select("name status"), Plan.findById(planId)]);
    if (!business) return res.status(404).json({ message: "Business not found" });
    if (business.status !== "approved") return res.status(400).json({ message: "Only approved businesses can buy a plan" });
    if (!plan) return res.status(404).json({ message: "Plan not found" });
    if (!plan.isActive) return res.status(400).json({ message: "This plan is not active" });

    let amount = plan.price;
    if (req.body.amount !== undefined && req.body.amount !== "") {
      amount = Number(req.body.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT)
        return res.status(400).json({ message: "Amount must be a number from 0 to 1,00,00,000" });
    }
    if (paymentMode === "free") amount = 0;

    const now = new Date();
    const current = await Subscription.findOne({ business: business._id, status: "active", endDate: { $gte: now } }).sort({ endDate: -1 });
    const startDate = current ? current.endDate : now;
    const endDate = new Date(startDate.getTime() + plan.durationDays * DAY);

    const sub = await Subscription.create({
      business: business._id, plan: plan._id, planName: plan.name, durationDays: plan.durationDays,
      amount: money(amount), startDate, endDate, paymentMode,
      paymentRef: String(req.body.paymentRef || "").trim().slice(0, 80),
      createdBy: req.user.id,
    });

    // TODO (Module 37 - Notifications): send the owner a confirmation / renewal receipt.
    // TODO (Module 39 - Featured listings): if plan.featuredListing, decide featured status from an ACTIVE subscription at read time (or via a daily job), so it ends when the plan ends.

    res.status(201).json({ ...sub.toObject(), state: stateOf(sub, now), renewed: Boolean(current) });
  } catch (err) {
    console.error("createSubscription:", err);
    res.status(500).json({ message: "Could not save subscription" });
  }
};

// PATCH /api/admin/subscriptions/:id/cancel   body: { reason }
// Refunds are handled in Module 38 (Payment Gateway); this only stops the plan.
exports.cancelSubscription = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid subscription id" });
    const reason = (typeof req.body.reason === "string" ? req.body.reason : "").trim().slice(0, 300);
    if (!reason) return res.status(400).json({ message: "Please write a reason for cancelling" });

    const sub = await Subscription.findOneAndUpdate(
      { _id: id, status: "active" },
      { status: "cancelled", cancelledAt: new Date(), cancelReason: reason },
      { new: true }
    ).populate("business", "name area phone");

    if (!sub) {
      const exists = await Subscription.exists({ _id: id });
      if (!exists) return res.status(404).json({ message: "Subscription not found" });
      return res.status(409).json({ message: "This subscription is already cancelled. Refresh the page." });
    }
    res.json({ ...sub.toObject(), state: stateOf(sub) });
  } catch (err) {
    console.error("cancelSubscription:", err);
    res.status(500).json({ message: "Could not cancel subscription" });
  }
};
