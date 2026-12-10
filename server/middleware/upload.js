// Safe uploads (multer). Run once:  npm i multer
// Every file is checked three ways: the label the browser sent, the size, and the REAL file signature (first bytes).
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const UPLOAD_DIR_ADS = path.join(process.cwd(), "uploads", "ads");
const UPLOAD_DIR_BIZ = path.join(process.cwd(), "uploads", "biz");               // public photos
const PRIVATE_DIR_DOCS = path.join(process.cwd(), "private-uploads", "docs");    // KYC documents: NOT served publicly
[UPLOAD_DIR_ADS, UPLOAD_DIR_BIZ, PRIVATE_DIR_DOCS].forEach((d) => fs.mkdirSync(d, { recursive: true }));

// SVG is deliberately NOT allowed (it can carry scripts). Extension comes from the checked type, never from the file name.
const EXT = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "application/pdf": ".pdf" };

const looksRight = (file) => {
  try {
    const fd = fs.openSync(file.path, "r");
    const head = Buffer.alloc(12);
    fs.readSync(fd, head, 0, 12, 0);
    fs.closeSync(fd);
    if (file.mimetype === "image/jpeg") return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (file.mimetype === "image/png") return head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    if (file.mimetype === "image/webp") return head.subarray(0, 4).toString() === "RIFF" && head.subarray(8, 12).toString() === "WEBP";
    if (file.mimetype === "application/pdf") return head.subarray(0, 4).toString() === "%PDF";
    return false;
  } catch { return false; }
};

const IMAGES = ["image/jpeg", "image/png", "image/webp"];

// field = form field name, max = how many files, mb = size limit, allowed = accepted types
const makeUploader = ({ dir, field, max = 1, mb = 2, allowed = IMAGES, label = "JPG, PNG or WebP images" }) => {
  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, dir),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString("hex") + EXT[file.mimetype]),
  });
  const upload = multer({
    storage, limits: { fileSize: mb * 1024 * 1024, files: max },
    fileFilter: (req, file, cb) => (allowed.includes(file.mimetype) ? cb(null, true) : cb(new Error("BAD_TYPE"))),
  }).array(field, max);

  return (req, res, next) =>
    upload(req, res, (err) => {
      const files = req.files || [];
      if (!err && files.every(looksRight)) { if (max === 1) req.file = files[0]; return next(); }
      files.forEach((f) => { try { fs.unlinkSync(f.path); } catch { /* already gone */ } });
      req.files = [];
      const message = err
        ? err.code === "LIMIT_FILE_SIZE" ? `A file is too large. Maximum size is ${mb} MB.`
        : err.code === "LIMIT_UNEXPECTED_FILE" || err.code === "LIMIT_FILE_COUNT" ? `You can upload at most ${max} file${max > 1 ? "s" : ""} here.`
        : err.message === "BAD_TYPE" ? `Only ${label} are allowed.`
        : "Could not upload the file"
        : "A file is not a real " + label.replace(" images", "") + ".";
      res.status(400).json({ message });
    });
};

exports.uploadAdImage = makeUploader({ dir: UPLOAD_DIR_ADS, field: "image", max: 1, mb: 2 });
exports.uploadBizPhotos = makeUploader({ dir: UPLOAD_DIR_BIZ, field: "photos", max: 8, mb: 2 });
exports.uploadBizLogo = makeUploader({ dir: UPLOAD_DIR_BIZ, field: "logo", max: 1, mb: 1 });
exports.uploadDocuments = makeUploader({ dir: PRIVATE_DIR_DOCS, field: "documents", max: 3, mb: 3, allowed: [...IMAGES, "application/pdf"], label: "PDF, JPG, PNG or WebP files" });
exports.UPLOAD_DIR_ADS = UPLOAD_DIR_ADS;
exports.UPLOAD_DIR_BIZ = UPLOAD_DIR_BIZ;
exports.PRIVATE_DIR_DOCS = PRIVATE_DIR_DOCS;
