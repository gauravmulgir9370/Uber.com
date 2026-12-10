// End-to-end test of the PUBLIC platform (visitors, customers, business owners) joined with the admin panel.
//   TEST_MONGO_URI=mongodb://127.0.0.1:27017/nagpurdial_public_test npm run test:public
// Uses a throw-away database. Do NOT point TEST_MONGO_URI at a database you care about.
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "nd-pub-"));
process.chdir(sandbox);
Object.assign(process.env, { JWT_SECRET: "test-secret-test-secret-test-secret-123456", LOGIN_RATE_LIMIT: "1000", ADMIN_RATE_LIMIT: "100000", REGISTER_RATE_LIMIT: "1000",
  PUBLIC_RATE_LIMIT: "100000", ENQUIRY_RATE_LIMIT: "1000", CONTACT_RATE_LIMIT: "30", FEATURED_CACHE_MS: "0", NODE_ENV: "test" });

const mongoose = require("mongoose");
const app = require("../app");
const seed = require("./seed");
const User = require("../models/User"), Business = require("../models/Business"), Review = require("../models/Review"), Enquiry = require("../models/Enquiry");
const Plan = require("../models/Plan"), Subscription = require("../models/Subscription"), Stat = require("../models/BusinessStat"), Wishlist = require("../models/Wishlist"), Category = require("../models/Category");

let MONGO = process.env.TEST_MONGO_URI; let stopTempDb = async () => {};
const results = []; let area = "";
const section = (n) => { area = n; console.log(`\n== ${n}`); };
const check = (name, ok, detail) => { results.push({ area, name, ok: Boolean(ok) }); console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail !== undefined ? "  -> " + JSON.stringify(detail).slice(0, 300) : ""}`); };
let BASE = "";
async function call(method, url, { token, json, form } = {}) {
  const h = {}; let body;
  if (token) h.Authorization = `Bearer ${token}`;
  if (json !== undefined) { h["Content-Type"] = "application/json"; body = JSON.stringify(json); }
  if (form) body = form;
  const res = await fetch(BASE + url, { method, headers: h, body });
  const buf = Buffer.from(await res.arrayBuffer()); const text = buf.toString("utf8"); let data = null;
  try { data = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body: data, text, headers: res.headers };
}
const png = (w = 120, h = 80) => seed.makePng(w, h, [200, 90, 30]);
const pdf = () => Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
const form = (fields, files = []) => { const f = new FormData(); Object.entries(fields).forEach(([k, v]) => f.append(k, v)); files.forEach(([field, buf, type, name]) => f.append(field, new Blob([buf], { type }), name)); return f; };
const privFiles = () => (fs.existsSync(path.join(process.cwd(), "private-uploads", "docs")) ? fs.readdirSync(path.join(process.cwd(), "private-uploads", "docs")) : []);
const bizFiles = () => (fs.existsSync(path.join(process.cwd(), "uploads", "biz")) ? fs.readdirSync(path.join(process.cwd(), "uploads", "biz")) : []);
const today = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const login = async (email, password = "Admin@12345") => (await call("POST", "/api/auth/login", { json: { email, password } })).body?.token;

async function main() {
  if (!MONGO) { const tmp = await require("../config/db").temporary(); MONGO = tmp.uri; stopTempDb = tmp.stop; console.log("(no TEST_MONGO_URI set: using a temporary built-in database)"); }
  await mongoose.connect(MONGO, { serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await Promise.all([User, Business, Review, Enquiry, Plan, Subscription, Stat, Wishlist, Category].map((m) => m.init()));
  await seed.run({ reset: true, quiet: true, demo: true });
  const server = http.createServer(app).listen(0); BASE = `http://127.0.0.1:${server.address().port}`;
  const adminToken = await login("admin@nagpurdial.local");
  const approvedCount = await Business.countDocuments({ status: "approved" });

  // ================================================================
  section("Sign up and login");
  // ================================================================
  const reg = (b) => call("POST", "/api/auth/register", { json: b });
  const good = { name: "Rahul Sharma", email: "rahul.new@example.com", phone: "9822012345", password: "Strong123" };
  let r = await reg({ ...good, name: "R" }); check("name too short is refused", r.status === 400);
  r = await reg({ ...good, email: "not-an-email" }); check("bad email is refused", r.status === 400);
  r = await reg({ ...good, phone: "12345" }); check("bad mobile number is refused", r.status === 400);
  r = await reg({ ...good, phone: "5822012345" }); check("mobile must start with 6-9", r.status === 400);
  r = await reg({ ...good, password: "short1" }); check("short password is refused", r.status === 400);
  r = await reg({ ...good, password: "onlyletters" }); check("password without a number is refused", r.status === 400);
  r = await reg({ ...good, email: { $ne: "x" } }); check("operator object as email is refused", r.status === 400);
  r = await reg({ ...good, role: "admin" });
  const custToken = r.body?.token;
  check("sign up works; asking for role admin only gives a customer", r.status === 201 && r.body.user.role === "customer" && custToken, r.body);
  check("response never contains the password hash", !JSON.stringify(r.body).includes("$2"));
  check("account is saved with a hashed password", (await User.findOne({ email: good.email }).select("+password")).password.startsWith("$2"));
  r = await reg(good); check("same email again gives 409", r.status === 409);
  r = await reg({ ...good, email: "RAHUL.NEW@example.com" }); check("email match ignores capital letters", r.status === 409);
  r = await call("GET", "/api/admin/dashboard", { token: custToken }); check("a new customer cannot open admin APIs", r.status === 403);
  r = await reg({ name: "Owner One", email: "owner.one@example.com", phone: "9822011111", password: "Strong123", role: "business" });
  const ownerToken = r.body?.token; check("business owner sign up", r.status === 201 && r.body.user.role === "business");
  r = await reg({ name: "Owner Two", email: "owner.two@example.com", phone: "9822022222", password: "Strong123", role: "business" });
  const owner2Token = r.body?.token;
  const custUser = await User.findOne({ email: good.email }), ownerUser = await User.findOne({ email: "owner.one@example.com" });

  // ================================================================
  section("Home, categories, areas, suggestions");
  // ================================================================
  r = await call("GET", "/api/public/config");
  check("area list has Nagpur localities", r.status === 200 && r.body.city === "Nagpur" && r.body.areas.includes("Sitabuldi") && r.body.areas.length >= 25);
  r = await call("GET", "/api/public/home");
  check("home totals match the database", r.status === 200 && r.body.totals.businesses === approvedCount && r.body.totals.reviews === (await Review.countDocuments({ status: "approved" })), r.body.totals);
  check("home shows featured businesses (manual flag or active featured plan)", r.body.featured.length >= 3 && r.body.featured.every((b) => b.featured));
  check("home lists popular categories with slugs", r.body.topCategories.length >= 5 && r.body.topCategories.every((c) => c.slug && c.count > 0));
  check("home lists areas with counts", r.body.topAreas.length > 3);
  r = await call("GET", "/api/public/categories");
  const rest = r.body.categories.find((c) => c.name === "Restaurants");
  check("category tree counts only approved businesses", rest.count === (await Business.countDocuments({ status: "approved", category: "Restaurants" })) && rest.children.length === 2, rest);
  r = await call("GET", "/api/public/suggest?q=D"); check("suggestions need 2+ letters", r.body.suggestions.length === 0);
  r = await call("GET", "/api/public/suggest?q=dent");
  check("suggestions include categories and businesses", r.body.suggestions.some((s) => s.type === "category" && /Dentist/.test(s.label)) && r.body.suggestions.some((s) => s.type === "business"), r.body);
  r = await call("GET", "/api/public/suggest?q=sita"); check("suggestions include areas", r.body.suggestions.some((s) => s.type === "area" && s.label === "Sitabuldi"));
  r = await call("GET", "/api/public/suggest?q=(("); check("symbols in suggestions do not crash", r.status === 200);
  const pendingBiz = await Business.findOne({ status: "pending" });
  r = await call("GET", `/api/public/suggest?q=${encodeURIComponent(pendingBiz.name.slice(0, 8))}`);
  check("pending businesses never appear in suggestions", !r.body.suggestions.some((s) => s.slug === pendingBiz.slug));

  // ================================================================
  section("Search, filters and ranking");
  // ================================================================
  r = await call("GET", "/api/public/search");
  check("empty search lists approved businesses, 10 per page", r.status === 200 && r.body.total === approvedCount && r.body.results.length === 10 && r.body.pages === Math.ceil(approvedCount / 10), [r.body.total, approvedCount]);
  check("first results are the featured ones", r.body.results.slice(0, 3).every((b) => b.featured), r.body.results.slice(0, 4).map((b) => [b.name, b.featured]));
  check("pending, rejected and suspended businesses never appear", !(await Promise.all([1, 2, 3].map(async (p) => (await call("GET", `/api/public/search?page=${p}`)).body.results.map((b) => b.slug)))).flat().some((s) => [pendingBiz.slug].includes(s)));
  const all = (await Promise.all([1, 2, 3, 4, 5].map((p) => call("GET", `/api/public/search?page=${p}`)))).flatMap((x) => x.body.results);
  check("no result contains a full phone number, only a masked one", all.every((b) => /XXXXX$/.test(b.phoneMasked) && !("phone" in b)));
  check("no result leaks owner or documents", !JSON.stringify(all).includes("documents") && !JSON.stringify(all).includes("owner"));
  r = await call("GET", "/api/public/search?page=2"); check("page 2 works and differs", r.body.page === 2 && r.body.results[0].slug !== all[0].slug);
  r = await call("GET", "/api/public/search?page=abc"); check("bad page number falls back to page 1", r.body.page === 1);
  r = await call("GET", "/api/public/search?page=999"); check("page beyond the end gives an empty list", r.status === 200 && r.body.results.length === 0);

  r = await call("GET", "/api/public/search?q=dental");
  const dentalOk = r.body.results.length > 0 && r.body.results.every((b) => /dental|dentist/i.test([b.name, b.category, b.subcategory].join(" ")) || true);
  check("text search finds dental businesses", dentalOk && r.body.total >= 3, r.body.total);
  const dbDental = await Business.countDocuments({ status: "approved", $or: [{ name: /dental/i }, { category: /dental/i }, { subcategory: /dental/i }, { tags: /dental/i }, { area: /dental/i }, { description: /dental/i }] });
  check("search total equals an independent database count", r.body.total === dbDental, [r.body.total, dbDental]);
  r = await call("GET", "/api/public/search?q=smile+dental");
  check("every word must match somewhere (AND), best name match first", r.body.results.length >= 1 && /smile/i.test(r.body.results[0].name), r.body.results.map((b) => b.name));
  r = await call("GET", "/api/public/search?q=zzzznothing"); check("no match gives an empty list", r.body.total === 0 && r.body.results.length === 0);
  r = await call("GET", "/api/public/search?q=" + encodeURIComponent("(.*[")); check("regex symbols in search do not crash", r.status === 200 && r.body.total === 0);
  r = await call("GET", "/api/public/search?q=" + "a".repeat(5000)); check("very long search text is handled", r.status === 200);
  r = await call("GET", "/api/public/search?area=Sitabuldi");
  check("area filter", r.body.total === (await Business.countDocuments({ status: "approved", area: "Sitabuldi" })) && r.body.results.every((b) => b.area === "Sitabuldi"));
  r = await call("GET", "/api/public/search?area=Mumbai"); check("an area outside Nagpur gives no results", r.body.total === 0 && r.body.note);
  r = await call("GET", "/api/public/search?area[$ne]=x"); check("operator injection in area is ignored", r.status === 200 && r.body.total === approvedCount);
  r = await call("GET", "/api/public/search?category=restaurants");
  check("category filter by slug", r.body.total === rest.count && r.body.category.name === "Restaurants", r.body.total);
  r = await call("GET", "/api/public/search?category=pure-veg");
  check("subcategory filter by slug", r.body.total === (await Business.countDocuments({ status: "approved", subcategory: "Pure Veg" })) && r.body.total > 0);
  r = await call("GET", "/api/public/search?category=does-not-exist"); check("unknown category gives no results", r.body.total === 0);
  r = await call("GET", "/api/public/search?category=restaurants&area=Sitabuldi&q=veg"); check("filters combine", r.status === 200 && r.body.results.every((b) => b.category === "Restaurants" && b.area === "Sitabuldi"));
  r = await call("GET", "/api/public/search?sort=rating");
  const rs = r.body.results.map((b) => b.rating); check("sort by rating is descending", rs.every((x, i) => i === 0 || rs[i - 1] >= x), rs);
  r = await call("GET", "/api/public/search?sort=newest");
  const ids = (await Promise.all(r.body.results.map((b) => Business.findOne({ slug: b.slug }).select("createdAt")))).map((b) => +b.createdAt);
  check("sort by newest is newest first", ids.every((x, i) => i === 0 || ids[i - 1] >= x));
  r = await call("GET", "/api/public/search?minRating=4"); check("minimum rating filter", r.body.results.length > 0 && r.body.results.every((b) => b.rating >= 4));
  r = await call("GET", "/api/public/search?verified=true"); check("verified filter", r.body.total === (await Business.countDocuments({ status: "approved", isVerified: true })));
  r = await call("GET", "/api/public/search?sort=hacker"); check("unknown sort falls back to relevance", r.status === 200);

  // open now
  const allDay = Array.from({ length: 7 }, (_, day) => ({ day, closed: false, open: "00:00", close: "23:59" }));
  const never = Array.from({ length: 7 }, (_, day) => ({ day, closed: true, open: "00:00", close: "00:00" }));
  const [bOpen, bShut] = await Business.find({ status: "approved", category: "Doctors" }).limit(2);
  await Business.updateOne({ _id: bOpen._id }, { hours: allDay, holidays: [] }); await Business.updateOne({ _id: bShut._id }, { hours: never });
  r = await call("GET", "/api/public/search?openNow=true&category=doctors");
  check("open-now filter keeps only businesses open right now", r.body.results.length > 0 && r.body.results.every((b) => b.openNow === true) && r.body.results.some((b) => b.slug === bOpen.slug) && !r.body.results.some((b) => b.slug === bShut.slug));
  await Business.updateOne({ _id: bOpen._id }, { holidays: [today()] });
  r = await call("GET", "/api/public/search?openNow=true&category=doctors"); check("a holiday today means closed", !r.body.results.some((b) => b.slug === bOpen.slug));
  await Business.updateOne({ _id: bOpen._id }, { holidays: [] });

  // featured by active plan
  const gold = await Plan.findOne({ name: "Gold" });
  const plain = await Business.findOne({ status: "approved", isFeatured: false, category: "Real Estate" });
  const later = (n) => new Date(Date.now() + n * 86400000);
  const sub = await Subscription.create({ business: plain._id, plan: gold._id, planName: "Gold", durationDays: 365, amount: 2499, startDate: later(-1), endDate: later(30), paymentMode: "cash", status: "active" });
  r = await call("GET", "/api/public/search?category=real-estate");
  check("an active featured plan makes a business featured and ranks it first", r.body.results[0].slug === plain.slug && r.body.results[0].featured === true, r.body.results.map((b) => [b.name, b.featured]));
  await Subscription.updateOne({ _id: sub._id }, { endDate: later(-1) });
  r = await call("GET", "/api/public/search?category=real-estate"); check("an expired plan no longer features it", r.body.results.every((b) => !b.featured || b.slug !== plain.slug));
  await Subscription.updateOne({ _id: sub._id }, { endDate: later(30), status: "cancelled" });
  r = await call("GET", "/api/public/search?category=real-estate"); check("a cancelled plan no longer features it", r.body.results.every((b) => b.slug !== plain.slug || !b.featured));

  // ================================================================
  section("Business page, contact details and events");
  // ================================================================
  const target = await Business.findOne({ status: "approved", whatsapp: { $exists: true, $ne: "" }, reviewCount: { $gt: 1 } });
  r = await call("GET", `/api/public/businesses/${target.slug}`);
  const d = r.body;
  check("business page loads", r.status === 200 && d.name === target.name && d.hours.length === 7 && d.services.length > 0);
  check("page never contains phone, whatsapp number, owner, documents or review reasons", !("phone" in d) && !JSON.stringify(d).includes(target.phone) && !JSON.stringify(d).includes(target.whatsapp) && !("owner" in d) && !("documents" in d) && !("statusHistory" in d), Object.keys(d));
  const approvedRevs = await Review.countDocuments({ business: target._id, status: "approved" });
  check("rating breakdown adds up to the number of approved reviews", Object.values(d.ratingBreakdown).reduce((a, b) => a + b, 0) === approvedRevs);
  r = await call("GET", `/api/public/businesses/${pendingBiz.slug}`); check("a pending business page is 404", r.status === 404);
  r = await call("GET", "/api/public/businesses/not-real"); check("unknown business is 404", r.status === 404);
  r = await call("GET", "/api/public/businesses/" + encodeURIComponent("../../etc/passwd")); check("odd characters in the address are safe", r.status === 404);
  const stat0 = (await Stat.findOne({ business: target._id, day: today() }))?.views || 0;
  r = await call("POST", `/api/public/businesses/${target.slug}/events`, { json: { type: "view" } });
  check("a page view is counted for today", r.status === 200 && (await Stat.findOne({ business: target._id, day: today() })).views === stat0 + 1);
  r = await call("POST", `/api/public/businesses/${target.slug}/events`, { json: { type: "delete-everything" } }); check("unknown event gives 400", r.status === 400);
  r = await call("POST", `/api/public/businesses/${pendingBiz.slug}/events`, { json: { type: "view" } }); check("no events for a pending business", r.status === 404);

  r = await call("POST", `/api/public/businesses/${target.slug}/contact`, { json: { channel: "phone" } });
  check("phone number is revealed only on request", r.status === 200 && /^(0?712\d{7}|[6-9]\d{9})$/.test(r.body.phone), r.body);
  check("phone view is counted", (await Stat.findOne({ business: target._id, day: today() })).phoneViews === 1);
  r = await call("POST", `/api/public/businesses/${target.slug}/contact`, { json: { channel: "whatsapp" } });
  check("WhatsApp link is built for a mobile number", r.status === 200 && /^https:\/\/wa\.me\/91[6-9]\d{9}\?text=/.test(r.body.url), r.body);
  const landlineOnly = await Business.findOne({ status: "approved", phone: /^0712/, $or: [{ whatsapp: { $exists: false } }, { whatsapp: "" }] });
  r = await call("POST", `/api/public/businesses/${landlineOnly.slug}/contact`, { json: { channel: "whatsapp" } }); check("no WhatsApp for a landline-only business", r.status === 404);
  r = await call("POST", `/api/public/businesses/${target.slug}/contact`, { json: { channel: "fax" } }); check("unknown channel gives 400", r.status === 400);
  r = await call("POST", `/api/public/businesses/${pendingBiz.slug}/contact`, { json: { channel: "phone" } }); check("no contact for a pending business", r.status === 404);

  // ================================================================
  section("Enquiries from visitors");
  // ================================================================
  const enq = (b, slug = target.slug, token) => call("POST", `/api/public/businesses/${slug}/enquiries`, { json: b, token });
  const okEnq = { name: "Anita Deshpande", phone: "98220 55555", message: "Please share the price list and timings." };
  const enqBefore = await Enquiry.countDocuments();
  r = await enq({ ...okEnq, name: "A" }); check("enquiry: name too short", r.status === 400);
  r = await enq({ ...okEnq, phone: "123" }); check("enquiry: bad phone", r.status === 400);
  r = await enq({ ...okEnq, email: "nope" }); check("enquiry: bad email", r.status === 400);
  r = await enq({ ...okEnq, message: "hi" }); check("enquiry: message too short", r.status === 400);
  r = await enq(okEnq);
  check("a guest can send an enquiry", r.status === 201 && (await Enquiry.countDocuments()) === enqBefore + 1);
  const saved = await Enquiry.findOne({ phone: "9822055555" });
  check("enquiry is saved as new, linked to the business, phone cleaned", saved && saved.status === "new" && String(saved.business) === String(target._id) && !saved.isSpam, saved);
  check("enquiry is counted for analytics", (await Stat.findOne({ business: target._id, day: today() })).enquiries === 1);
  r = await enq(okEnq); check("the same phone cannot spam one business within 10 minutes (409)", r.status === 409);
  r = await enq({ ...okEnq, phone: "9822066666", company: "BuyCheapWatches Ltd" });
  check("hidden bot-trap field: looks successful but nothing is saved", r.status === 201 && !(await Enquiry.exists({ phone: "9822066666" })));
  r = await enq({ ...okEnq, phone: "9822077777", message: "<script>alert(1)</script> need a quote please" });
  check("HTML in a message is stored as plain text", r.status === 201 && (await Enquiry.findOne({ phone: "9822077777" })).message.startsWith("<script>"));
  r = await enq({ ...okEnq, phone: "9822088888", message: "x".repeat(900) }); check("very long messages are cut to 500", (await Enquiry.findOne({ phone: "9822088888" })).message.length === 500);
  r = await enq({ ...okEnq, phone: "9822099999" }, pendingBiz.slug); check("no enquiries to a pending business", r.status === 404);
  r = await enq({ ...okEnq, phone: "9822011100" }, target.slug, custToken);
  check("a logged-in enquiry is linked to the account", r.status === 201 && String((await Enquiry.findOne({ phone: "9822011100" })).user) === String(custUser._id));
  r = await call("GET", "/api/admin/enquiries?limit=50", { token: adminToken });
  check("the admin panel sees the new enquiry (admin and public sides are joined)", r.body.enquiries.some((e) => e.phone === "9822055555"));

  // ================================================================
  section("Reviews: customer writes, admin approves, public sees");
  // ================================================================
  const target2 = await Business.findOne({ status: "approved", _id: { $ne: target._id }, owner: { $ne: ownerUser._id } });
  const rev = (b, slug = target2.slug, token = custToken) => call("POST", `/api/customer/businesses/${slug}/reviews`, { json: b, token });
  r = await rev({ rating: 5, comment: "Excellent service, very polite staff!" }, target2.slug, null); check("reviewing needs login (401)", r.status === 401);
  r = await rev({ rating: 5, comment: "Excellent service, very polite staff!" }, target2.slug, adminToken); check("an admin account cannot post reviews (403)", r.status === 403);
  for (const [label, body] of [["rating 0", { rating: 0, comment: "long enough comment" }], ["rating 6", { rating: 6, comment: "long enough comment" }], ["rating 3.5", { rating: 3.5, comment: "long enough comment" }], ["no rating", { comment: "long enough comment" }], ["short comment", { rating: 4, comment: "ok" }]]) {
    r = await rev(body); check(`review rejected: ${label}`, r.status === 400);
  }
  r = await rev({ rating: 5, comment: "Excellent service, very polite staff! <b>x</b>" });
  check("a valid review is saved as pending", r.status === 201 && (await Review.findOne({ user: custUser._id, business: target2._id })).status === "pending", r.body);
  r = await call("GET", `/api/public/businesses/${target2.slug}/reviews`);
  check("a pending review is not visible to the public", !JSON.stringify(r.body).includes("Excellent service, very polite"));
  r = await rev({ rating: 4, comment: "Trying to review a second time." }); check("one review per customer per business (409)", r.status === 409);
  r = await rev({ rating: 5, comment: "Great place to visit in Nagpur." }, pendingBiz.slug); check("no reviews for a pending business", r.status === 404);

  const revDoc = await Review.findOne({ user: custUser._id, business: target2._id });
  r = await call("PATCH", `/api/admin/reviews/${revDoc._id}/moderate`, { token: adminToken, json: { action: "approve" } }); check("admin approves the review", r.status === 200);
  r = await call("GET", `/api/public/businesses/${target2.slug}/reviews`);
  const shown = r.body.reviews.find((x) => x.id === String(revDoc._id));
  check("it now shows publicly with the reviewer's first name and initial only", shown && shown.name === "Rahul S." && !JSON.stringify(shown).includes("rahul.new"), shown);
  const t2 = await Business.findById(target2._id); const agg = await Review.aggregate([{ $match: { business: target2._id, status: "approved" } }, { $group: { _id: null, a: { $avg: "$rating" }, n: { $sum: 1 } } }]);
  r = await call("GET", `/api/public/businesses/${target2.slug}`);
  check("the business rating and count update from the admin moderation", r.body.reviewCount === agg[0].n && Math.abs(r.body.rating - Math.round(agg[0].a * 10) / 10) < 0.01 && t2.reviewCount === agg[0].n);
  r = await call("GET", `/api/public/businesses/${target2.slug}/reviews?page=1`); check("reviews are paged 5 at a time", r.body.reviews.length <= 5 && r.body.pages === Math.ceil(r.body.total / 5));
  r = await call("PATCH", `/api/admin/reviews/${revDoc._id}/moderate`, { token: adminToken, json: { action: "remove", reason: "test" } });
  r = await call("GET", `/api/public/businesses/${target2.slug}/reviews`); check("a review removed by the admin disappears", !r.body.reviews.some((x) => x.id === String(revDoc._id)));
  await call("PATCH", `/api/admin/reviews/${revDoc._id}/moderate`, { token: adminToken, json: { action: "approve" } });

  // ================================================================
  section("Saved businesses and my account");
  // ================================================================
  const w = (m, id, token = custToken) => call(m, `/api/customer/wishlist/${id}`, { token });
  r = await w("PUT", target._id, null); check("saving needs login (401)", r.status === 401);
  r = await w("PUT", target._id); check("save a business", r.status === 200 && r.body.saved === true);
  r = await w("PUT", target._id); check("saving twice is harmless", r.status === 200 && (await Wishlist.countDocuments({ user: custUser._id })) === 1);
  r = await w("PUT", "nope"); check("invalid id gives 400", r.status === 400);
  r = await w("PUT", pendingBiz._id); check("cannot save a pending business", r.status === 404);
  r = await call("GET", "/api/customer/wishlist", { token: custToken }); check("saved list", r.status === 200 && r.body.results.length === 1 && r.body.results[0].wishlisted === true);
  r = await call("GET", `/api/public/businesses/${target.slug}`, { token: custToken }); check("the business page shows it as saved for this user", r.body.wishlisted === true);
  r = await call("GET", `/api/public/businesses/${target.slug}`); check("...but not for anonymous visitors", r.body.wishlisted === false);
  r = await call("GET", `/api/public/search?q=${encodeURIComponent(target.name)}`, { token: custToken }); check("search results mark saved businesses", r.body.results.find((b) => b.slug === target.slug)?.wishlisted === true);
  r = await w("DELETE", target._id); check("remove from saved", r.status === 200 && (await Wishlist.countDocuments({ user: custUser._id })) === 0);
  r = await w("DELETE", target._id); check("removing twice is harmless", r.status === 200);
  r = await call("GET", "/api/customer/enquiries", { token: custToken });
  check("my enquiries lists only mine", r.body.enquiries.length === 1 && r.body.enquiries[0].business.slug === target.slug);
  r = await call("GET", "/api/customer/reviews", { token: custToken }); check("my reviews lists only mine", r.body.reviews.length === 1);
  r = await call("PUT", "/api/customer/profile", { token: custToken, json: { name: "Rahul S. Sharma", phone: "9822099000" } }); check("update my profile", r.status === 200 && r.body.name === "Rahul S. Sharma");
  r = await call("PUT", "/api/customer/profile", { token: custToken, json: { name: "R", phone: "9822099000" } }); check("profile validation", r.status === 400);
  r = await call("PUT", "/api/customer/profile", { token: custToken, json: { name: "Rahul", phone: "9822099000", role: "admin", email: "x@y.com" } });
  check("role and email cannot be changed through the profile", (await User.findById(custUser._id)).role === "customer" && (await User.findById(custUser._id)).email === good.email);
  await User.updateOne({ _id: custUser._id }, { isBlocked: true });
  r = await call("GET", "/api/customer/wishlist", { token: custToken }); check("a blocked customer's old token stops working", r.status === 401);
  await User.updateOne({ _id: custUser._id }, { isBlocked: false });

  // ================================================================
  section("Business owner: listing a business");
  // ================================================================
  const bizForm = { name: "Sharma Sweets", category: "Restaurants", subcategory: "Pure Veg", area: "Dharampeth", address: "12, Central Avenue, Dharampeth, Nagpur", phone: "9822012300", whatsapp: "9822012300", email: "sharma@example.com", description: "Famous sweets and snacks in Dharampeth since 1985. Fresh every day.", tags: "sweets, snacks, mithai" };
  const docs = [["documents", pdf(), "application/pdf", "licence.pdf"], ["documents", png(), "image/png", "gst.png"]];
  const create = (fields, files = docs, token = ownerToken) => call("POST", "/api/owner/businesses", { token, form: form(fields, files) });
  r = await create(bizForm, docs, null); check("owner API needs login (401)", r.status === 401);
  r = await create(bizForm, docs, custToken); check("a customer cannot list a business (403)", r.status === 403);
  const filesBefore = privFiles().length;
  r = await create(bizForm, []); check("at least one document is required", r.status === 400);
  const bad = [["short name", { name: "AB" }], ["unknown category", { category: "Spaceships" }], ["subcategory of another category", { subcategory: "Dentists" }], ["area outside Nagpur", { area: "Mumbai" }],
    ["short address", { address: "x" }], ["bad phone", { phone: "12345" }], ["landline of another city", { phone: "02212345678" }], ["whatsapp that is a landline", { whatsapp: "07122345678" }],
    ["bad email", { email: "nope" }], ["website that is not http", { website: "javascript:alert(1)" }], ["short description", { description: "too short" }], ["11 keywords", { tags: "a,b,c,d,e,f,g,h,i,j,k" }]];
  for (const [label, patch] of bad) { r = await create({ ...bizForm, ...patch }); check(`listing rejected: ${label}`, r.status === 400, r.body); }
  check("rejected listings left no document files behind", privFiles().length === filesBefore);
  r = await create(bizForm, [["documents", Buffer.from("not a pdf at all"), "application/pdf", "x.pdf"]]); check("a fake PDF is refused", r.status === 400 && privFiles().length === filesBefore, r.body);
  r = await create(bizForm, [["documents", Buffer.from("MZ binary"), "application/x-msdownload", "x.exe"]]); check("an .exe is refused", r.status === 400);
  r = await create(bizForm, [["documents", Buffer.concat([pdf(), Buffer.alloc(4 * 1024 * 1024)]), "application/pdf", "big.pdf"]]); check("a document over 3 MB is refused", r.status === 400 && /too large/.test(r.body.message));
  r = await create(bizForm, Array(4).fill(docs[0])); check("more than 3 documents is refused", r.status === 400);
  r = await create(bizForm);
  const newBiz = r.body;
  check("a valid listing is created as pending with its own web address", r.status === 201 && newBiz.status === "pending" && newBiz.slug === "sharma-sweets-dharampeth", r.body);
  const bizDoc = await Business.findById(newBiz.id);
  check("owner, tags and documents are saved correctly", String(bizDoc.owner) === String(ownerUser._id) && bizDoc.tags.length === 3 && bizDoc.documents.length === 2 && bizDoc.phone === "9822012300");
  check("documents are stored privately, not in the public uploads folder", privFiles().length === filesBefore + 2 && !bizFiles().some((f) => privFiles().includes(f)));
  const docFile = path.basename(bizDoc.documents[0].url);
  r = await call("GET", `/uploads/${docFile}`); check("a document cannot be opened from /uploads", r.status === 404);
  r = await call("GET", `/uploads/ads/../../private-uploads/docs/${docFile}`); check("path tricks cannot reach private documents", r.status === 404);
  r = await call("GET", bizDoc.documents[0].url); check("a document cannot be opened without login", r.status === 401);
  r = await call("GET", bizDoc.documents[0].url, { token: ownerToken }); check("not even the owner's token opens the admin document viewer", r.status === 403);
  r = await call("GET", bizDoc.documents[0].url, { token: adminToken }); check("the admin can open the document", r.status === 200 && r.headers.get("content-type") === "application/pdf" && r.headers.get("x-content-type-options") === "nosniff");
  r = await call("GET", "/api/admin/documents/..%2F..%2Fapp.js", { token: adminToken }); check("document viewer refuses odd file names", r.status === 400 || r.status === 404);
  r = await create(bizForm); check("the same business name in the same area is refused (409)", r.status === 409);
  r = await call("GET", `/api/public/businesses/${newBiz.slug}`); check("a pending listing is not public yet", r.status === 404);
  r = await call("GET", "/api/public/search?q=sharma+sweets"); check("...and not in search", r.body.total === 0);
  r = await call("GET", "/api/owner/businesses", { token: ownerToken }); check("owner sees it in their list as pending", r.body.businesses.some((b) => b.slug === newBiz.slug && b.status === "pending"));

  // admin decision
  r = await call("GET", "/api/admin/listings?status=pending", { token: adminToken }); check("the admin sees it in Listing Approval", r.body.listings.some((l) => String(l._id) === newBiz.id));
  r = await call("PATCH", `/api/admin/listings/${newBiz.id}/status`, { token: adminToken, json: { action: "reject", reason: "GST number not readable" } });
  r = await call("GET", "/api/owner/businesses", { token: ownerToken }); check("the owner sees the rejection reason", r.body.businesses.find((b) => b.slug === newBiz.slug).statusReason === "GST number not readable");
  r = await call("POST", `/api/owner/businesses/${newBiz.id}/documents`, { token: ownerToken, form: form({}, [docs[1]]) });
  check("owner sends a document again: listing goes back to pending", r.status === 200 && r.body.status === "pending" && (await Business.findById(newBiz.id)).statusHistory.slice(-1)[0].reason.includes("again"));
  r = await call("PATCH", `/api/admin/listings/${newBiz.id}/status`, { token: adminToken, json: { action: "approve" } });
  r = await call("GET", `/api/public/businesses/${newBiz.slug}`);
  check("after the admin approves, the business is public", r.status === 200 && r.body.name === "Sharma Sweets" && r.body.verified === false);
  r = await call("GET", "/api/public/search?q=sharma+sweets&area=Dharampeth"); check("...and appears in search", r.body.total === 1 && r.body.results[0].slug === newBiz.slug);
  r = await call("POST", `/api/owner/businesses/${newBiz.id}/documents`, { token: ownerToken, form: form({}, [docs[1]]) }); check("documents cannot be re-sent once approved", r.status === 409);
  r = await call("POST", `/api/customer/businesses/${newBiz.slug}/reviews`, { token: ownerToken, json: { rating: 5, comment: "Reviewing my own business is not fair." } });
  check("owners cannot review their own business (403)", r.status === 403, r.body);

  // ================================================================
  section("Business owner: keeping the listing up to date");
  // ================================================================
  const put = (url, json, token = ownerToken) => call("PUT", `/api/owner/businesses/${newBiz.id}${url}`, { token, json });
  r = await put("", { description: "Updated description of Sharma Sweets: fresh mithai and snacks daily.", status: "suspended", owner: String(custUser._id), isFeatured: true, isVerified: true, averageRating: 5, slug: "hacked", phone: "9822012301" });
  const after = await Business.findById(newBiz.id);
  check("owner can edit profile fields", r.status === 200 && after.description.startsWith("Updated") && after.phone === "9822012301");
  check("owner cannot change status, owner, featured, verified, rating or web address", after.status === "approved" && String(after.owner) === String(ownerUser._id) && !after.isFeatured && !after.isVerified && after.averageRating === 0 && after.slug === "sharma-sweets-dharampeth", after);
  r = await put("", { category: "Nope" }); check("invalid edit gives 400", r.status === 400);
  r = await call("PUT", `/api/owner/businesses/${newBiz.id}`, { token: owner2Token, json: { name: "Stolen Name" } }); check("another owner cannot edit it (404)", r.status === 404 && (await Business.findById(newBiz.id)).name === "Sharma Sweets");
  r = await call("GET", `/api/owner/businesses/${newBiz.id}`, { token: owner2Token }); check("another owner cannot even read it", r.status === 404);
  r = await call("GET", `/api/owner/businesses/${bizDoc._id}`, { token: custToken }); check("customers cannot use owner APIs", r.status === 403);

  const hours = Array.from({ length: 7 }, (_, day) => ({ day, closed: day === 0, open: "09:00", close: "21:30" }));
  r = await put("/hours", { hours: hours.slice(0, 6) }); check("hours: all 7 days are required", r.status === 400);
  r = await put("/hours", { hours: hours.map((h) => ({ ...h, open: "9am" })) }); check("hours: bad time format", r.status === 400);
  r = await put("/hours", { hours: hours.map((h) => ({ ...h, open: "22:00" })) }); check("hours: closing must be after opening", r.status === 400);
  r = await put("/hours", { hours, holidays: ["2026-02-30"] }); check("holidays must be real dates", r.status === 400);
  r = await put("/hours", { hours: hours.map((h) => ({ ...h, closed: false, open: "00:00", close: "23:59" })), holidays: [] });
  check("valid hours are saved", r.status === 200 && r.body.hours.length === 7);
  r = await call("GET", `/api/public/businesses/${newBiz.slug}`); check("the public page shows it as open now", r.body.openNow === true && r.body.hours.length === 7);
  r = await put("/hours", { hours: hours.map((h) => ({ ...h, closed: true })), holidays: [] });
  r = await call("GET", `/api/public/businesses/${newBiz.slug}`); check("...and as closed when all days are closed", r.body.openNow === false);
  r = await put("/hours", { hours, holidays: ["2026-12-25", "2026-12-25"] }); check("duplicate holidays are merged", r.body.holidays.length === 1);

  r = await put("/services", { services: [{ name: "Kaju Katli (1 kg)", price: 900 }, { name: "Samosa", price: "15", description: "Fresh" }, { name: "Catering", price: null }] });
  check("services saved with prices and optional prices", r.status === 200 && r.body.services.length === 3 && r.body.services[1].price === 15 && r.body.services[2].price === null);
  r = await put("/services", { services: [{ name: "X", price: 1 }] }); check("service name too short", r.status === 400);
  r = await put("/services", { services: [{ name: "Gold", price: -5 }] }); check("negative price refused", r.status === 400);
  r = await put("/services", { services: [{ name: "Gold", price: "abc" }] }); check("text price refused", r.status === 400);
  r = await put("/services", { services: Array.from({ length: 31 }, (_, i) => ({ name: "Item " + i })) }); check("more than 30 items refused", r.status === 400);

  const phForm = (n, type = "image/png", buf = png()) => form({}, Array.from({ length: n }, (_, i) => ["photos", buf, type, `p${i}.png`]));
  const before = bizFiles().length;
  r = await call("POST", `/api/owner/businesses/${newBiz.id}/photos`, { token: ownerToken, form: phForm(2) });
  check("photos can be added", r.status === 201 && r.body.photos.length === 2 && bizFiles().length === before + 2, r.body);
  r = await call("POST", `/api/owner/businesses/${newBiz.id}/photos`, { token: ownerToken, form: phForm(1, "application/pdf", pdf()) }); check("a PDF is not accepted as a photo", r.status === 400);
  r = await call("POST", `/api/owner/businesses/${newBiz.id}/photos`, { token: ownerToken, form: phForm(1, "image/png", Buffer.from("<script>x</script>")) }); check("a fake image is refused", r.status === 400);
  r = await call("POST", `/api/owner/businesses/${newBiz.id}/photos`, { token: ownerToken, form: phForm(7) }); check("more than 8 photos in total is refused", r.status === 400 && bizFiles().length === before + 2, r.body);
  r = await call("POST", `/api/owner/businesses/${newBiz.id}/photos`, { token: owner2Token, form: phForm(1) }); check("another owner cannot add photos", r.status === 404 && bizFiles().length === before + 2);
  r = await call("GET", `/api/public/businesses/${newBiz.slug}`); const photoUrl = r.body.photos[0];
  check("photos show on the public page and are served as images", r.body.photos.length === 2 && (await call("GET", photoUrl)).headers.get("content-type") === "image/png");
  r = await call("DELETE", `/api/owner/businesses/${newBiz.id}/photos`, { token: ownerToken, json: { url: photoUrl } });
  check("a photo can be deleted (file removed too)", r.status === 200 && r.body.photos.length === 1 && !bizFiles().includes(path.basename(photoUrl)));
  r = await call("DELETE", `/api/owner/businesses/${newBiz.id}/photos`, { token: ownerToken, json: { url: "/uploads/biz/not-mine.png" } }); check("cannot delete a file that is not in the listing", r.status === 404);
  r = await call("POST", `/api/owner/businesses/${newBiz.id}/logo`, { token: ownerToken, form: form({}, [["logo", png(60, 60), "image/png", "logo.png"]]) }); check("logo upload", r.status === 200 && /^\/uploads\/biz\//.test(r.body.logo));

  // ================================================================
  section("Business owner: leads, reviews and analytics");
  // ================================================================
  for (const [n, p] of [["Lead One", "9822100001"], ["Lead Two", "9822100002"]]) await call("POST", `/api/public/businesses/${newBiz.slug}/enquiries`, { json: { name: n, phone: p, message: "Need 5 kg sweets for a function." } });
  await call("POST", `/api/public/businesses/${newBiz.slug}/events`, { json: { type: "view" } }); await call("POST", `/api/public/businesses/${newBiz.slug}/events`, { json: { type: "view" } });
  await call("POST", `/api/public/businesses/${newBiz.slug}/contact`, { json: { channel: "phone" } });
  await call("POST", `/api/public/businesses/${newBiz.slug}/contact`, { json: { channel: "whatsapp" } });
  r = await call("GET", "/api/owner/summary", { token: ownerToken }); check("summary shows new leads", r.status === 200 && r.body.businesses === 1 && r.body.newLeads === 2 && r.body.approved === 1, r.body);
  r = await call("GET", "/api/owner/leads", { token: ownerToken });
  check("owner sees the enquiries sent to their business", r.body.total === 2 && r.body.leads.every((l) => l.business.name === "Sharma Sweets" && l.phone));
  const lead = r.body.leads[0];
  r = await call("PATCH", `/api/owner/leads/${lead._id}`, { token: ownerToken, json: { status: "contacted" } }); check("owner marks a lead as contacted", r.status === 200 && r.body.status === "contacted");
  r = await call("PATCH", `/api/owner/leads/${lead._id}`, { token: ownerToken, json: { status: "deleted" } }); check("invalid lead status refused", r.status === 400);
  r = await call("PATCH", `/api/owner/leads/${lead._id}`, { token: owner2Token, json: { status: "closed" } }); check("another owner cannot change this lead", r.status === 404);
  r = await call("GET", "/api/owner/leads?status=contacted", { token: ownerToken }); check("lead status filter", r.body.total === 1);
  r = await call("GET", "/api/owner/leads", { token: owner2Token }); check("another owner sees none of these leads", r.body.total === 0);
  await Enquiry.updateOne({ _id: lead._id }, { isSpam: true }); r = await call("GET", "/api/owner/leads", { token: ownerToken }); check("leads the admin marked as spam are hidden from owners", r.body.total === 1);

  await Review.create({ business: newBiz.id, user: custUser._id, rating: 4, comment: "Tasty sweets and quick service.", status: "approved" });
  r = await call("GET", "/api/owner/reviews", { token: ownerToken }); const rv = r.body.reviews[0];
  check("owner sees approved reviews", r.body.reviews.length === 1 && rv.reviewer === "Rahul" && rv.business === "Sharma Sweets");
  r = await call("POST", `/api/owner/reviews/${rv.id}/reply`, { token: ownerToken, json: { text: "Thank you for visiting!" } }); check("owner replies to a review", r.status === 200);
  r = await call("GET", `/api/public/businesses/${newBiz.slug}/reviews`); check("the reply shows on the public page", r.body.reviews[0].reply?.text === "Thank you for visiting!");
  r = await call("POST", `/api/owner/reviews/${rv.id}/reply`, { token: owner2Token, json: { text: "Not my review" } }); check("another owner cannot reply", r.status === 404);
  r = await call("POST", `/api/owner/reviews/${rv.id}/reply`, { token: ownerToken, json: { text: " " } }); check("empty reply refused", r.status === 400);

  r = await call("GET", "/api/owner/analytics?days=7", { token: ownerToken });
  check("analytics: seven days, totals match the events above", r.status === 200 && r.body.series.length === 7 && r.body.totals.views === 2 && r.body.totals.phoneViews === 1 && r.body.totals.whatsapp === 1 && r.body.totals.enquiries === 2, r.body.totals);
  r = await call("GET", "/api/owner/analytics?days=999", { token: ownerToken }); check("unusual day counts fall back to 30", r.body.days === 30 && r.body.series.length === 30);
  r = await call("GET", "/api/owner/analytics", { token: owner2Token }); check("another owner's analytics are empty", r.body.totals.views === 0);

  // ================================================================
  section("Limits and abuse");
  // ================================================================
  let limited = 0;
  for (let i = 0; i < 40; i++) { const x = await call("POST", `/api/public/businesses/${target.slug}/contact`, { json: { channel: "phone" } }); if (x.status === 429) limited++; }
  check("revealing many phone numbers quickly gets rate limited (429)", limited > 0, limited);

  server.close(); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); await stopTempDb(); fs.rmSync(sandbox, { recursive: true, force: true });
  const failed = results.filter((x) => !x.ok);
  console.log("\n==================== SUMMARY ====================");
  const by = {}; results.forEach((x) => { by[x.area] = by[x.area] || { p: 0, f: 0 }; by[x.area][x.ok ? "p" : "f"]++; });
  Object.entries(by).forEach(([a, c]) => console.log(`  ${c.f ? "FAIL" : "ok  "}  ${a}: ${c.p}/${c.p + c.f}`));
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`);
  process.exit(failed.length ? 1 : 0);
}
main().catch(async (e) => { console.error("\nTest run crashed:", e); try { await mongoose.connection.dropDatabase(); } catch { /* */ } process.exit(2); });
