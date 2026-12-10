// Express app (no listen / no database connection here, so tests can use it directly).
const path = require("path");
const fs = require("fs");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");

const app = express();
app.disable("x-powered-by");
// "simple" query parser: ?category[$ne]=x is NOT turned into an object, which blocks MongoDB operator injection.
app.set("query parser", "simple");
app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);

// Admin images are loaded by the React app from another origin during development, so allow cross-origin reads.
// Images may come from this site, inline data, the browser's own upload preview (blob:), and any CDN you list in CSP_IMG_HOSTS
// (for example res.cloudinary.com if review photos are stored there). Everything else stays blocked by Helmet's default policy.
const imgHosts = (process.env.CSP_IMG_HOSTS || "").split(",").map((s) => s.trim()).filter(Boolean);
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: {
      directives: { ...helmet.contentSecurityPolicy.getDefaultDirectives(), "img-src": ["'self'", "data:", "blob:", ...imgHosts] },
    },
  })
);

const origins = (process.env.CLIENT_URL || "http://localhost:5173").split(",").map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: origins }));
app.use(express.json({ limit: "100kb" }));

// Uploaded banner images (Module 32)
app.use(
  "/uploads",
  express.static(path.join(process.cwd(), "uploads"), {
    index: false,
    dotfiles: "deny",
    setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
  })
);

app.get("/api/health", (req, res) => res.json({ ok: true }));

app.use("/api/auth", require("./routes/auth.routes"));
app.use("/api/public", require("./routes/public.routes"));      // visitors: home, search, business pages
app.use("/api/customer", require("./routes/customer.routes"));  // logged-in customers
app.use("/api/owner", require("./routes/owner.routes"));        // business owners
app.use("/api/admin", require("./routes/admin.routes"));

// Production: serve the built React app from the same server (npm run build inside /client first).
const dist = path.join(__dirname, "..", "client", "dist");
if (process.env.NODE_ENV === "production" && fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/|uploads\/).*/, (req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use("/api", (req, res) => res.status(404).json({ message: "Not found" }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid JSON" });
  if (err.type === "entity.too.large") return res.status(413).json({ message: "Request is too large" });
  console.error(err);
  res.status(500).json({ message: "Something went wrong" });
});

module.exports = app;
