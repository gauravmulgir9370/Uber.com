// Adds DEMO traffic (page views, calls, WhatsApp clicks) for the last 90 days and a few older subscriptions,
// so the dashboard charts have something to show. Safe to run again: it does nothing if traffic already exists.
//   npm run seed:analytics            (add demo data if there is none)
//   npm run seed:analytics -- --force (add more even if traffic already exists)
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const Business = require("../models/Business");
const BusinessStat = require("../models/BusinessStat");
const Subscription = require("../models/Subscription");
const Plan = require("../models/Plan");
const User = require("../models/User");

const DAY = 24 * 3600 * 1000;
const IST = 330 * 60 * 1000;
const ymd = (d) => new Date(d.getTime() + IST).toISOString().slice(0, 10);

const rng = (() => { let a = 777; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();

exports.run = async function run({ quiet = false, force = false } = {}) {
  const log = (...a) => { if (!quiet) console.log(...a); };
  if (!force && (await BusinessStat.countDocuments()) > 0) { log("Traffic data already exists, nothing added. Use --force to add more."); return false; }

  const businesses = await Business.find({ status: "approved" }).select("_id isFeatured isVerified averageRating createdAt");
  if (!businesses.length) { log("No approved businesses yet, so no traffic was generated."); return false; }

  // each business gets its own popularity, so the "Top businesses" table has a real ranking
  const weight = new Map(businesses.map((b) => [String(b._id), 0.3 + rng() * 1.4 + (b.isFeatured ? 0.8 : 0) + (b.isVerified ? 0.3 : 0) + (b.averageRating || 0) / 10]));

  const rows = [];
  for (let i = 89; i >= 0; i--) {
    const date = new Date(Date.now() - i * DAY);
    const dow = new Date(date.getTime() + IST).getUTCDay();
    const weekend = dow === 0 || dow === 6 ? 1.18 : 1;                 // directories are busier on weekends
    const growth = 0.55 + ((90 - i) / 90) * 0.75;                      // traffic climbs over the quarter
    for (const b of businesses) {
      if (new Date(b.createdAt) > date) continue;                       // no traffic before the listing existed
      const base = weight.get(String(b._id)) * growth * weekend;
      const views = Math.round((18 + rng() * 34) * base);
      const phone = Math.round(views * (0.05 + rng() * 0.05));
      const whatsapp = Math.round(views * (0.03 + rng() * 0.04));
      const enquiries = Math.round(views * (0.01 + rng() * 0.02));
      rows.push({ updateOne: { filter: { business: b._id, day: ymd(date) }, update: { $setOnInsert: { views, phoneViews: phone, whatsapp, enquiries } }, upsert: true } });
    }
  }
  await BusinessStat.bulkWrite(rows, { ordered: false });
  log(`Added ${rows.length} days of demo traffic.`);

  // a few older paid subscriptions so the 6-month revenue chart is not flat
  const already = await Subscription.countDocuments({ paymentRef: /^DEMO-/ });
  const plans = await Plan.find({ price: { $gt: 0 } });
  const admin = await User.findOne({ role: "admin" }).select("_id");
  if (!already && plans.length) {
    const modes = ["upi", "cash", "online", "bank_transfer"];
    const subs = [];
    for (let m = 1; m <= 5; m++) {
      const count = 1 + Math.floor(rng() * 3) + (5 - m > 2 ? 1 : 0);
      for (let k = 0; k < count; k++) {
        const plan = plans[Math.floor(rng() * plans.length)];
        const b = businesses[Math.floor(rng() * businesses.length)];
        const startDate = new Date(Date.now() - (m * 30 + Math.floor(rng() * 24)) * DAY);
        subs.push({ business: b._id, plan: plan._id, planName: plan.name, durationDays: plan.durationDays, amount: plan.price, startDate, endDate: new Date(startDate.getTime() + plan.durationDays * DAY), paymentMode: modes[Math.floor(rng() * modes.length)], paymentRef: `DEMO-${m}-${k}`, createdBy: admin?._id, createdAt: startDate });
      }
    }
    await Subscription.insertMany(subs);
    log(`Added ${subs.length} demo subscriptions.`);
  }
  return true;
};

if (require.main === module) {
  (async () => {
    try { await connectDB(); await exports.run({ force: process.argv.includes("--force") }); }
    catch (err) { console.error("Seed failed:", err.message); process.exitCode = 1; }
    finally { await mongoose.disconnect(); }
  })();
}
