const mongoose = require("mongoose");
const { Schema } = mongoose;

// NOTE FOR THE TEAM: the Business Registration module owns this model. The admin panel needs the fields below.
// (documents uses an explicit sub-schema because a plain { type: String } key inside an array would be read by Mongoose as a data type.)
const documentSchema = new Schema({ type: { type: String }, name: String, url: String }, { _id: false });
const historySchema = new Schema(
  { status: String, reason: String, at: { type: Date, default: Date.now }, by: { type: Schema.Types.ObjectId, ref: "User" } },
  { _id: false }
);

const hourSchema = new Schema({ day: { type: Number, min: 0, max: 6 }, closed: { type: Boolean, default: false }, open: String, close: String }, { _id: false });
const serviceSchema = new Schema({ name: { type: String, trim: true, maxlength: 80 }, price: { type: Number, min: 0, default: null }, description: { type: String, trim: true, maxlength: 200 } }, { _id: false });

const businessSchema = new Schema(
  {
    slug: { type: String, unique: true, sparse: true },       // address on the public site: /b/<slug>
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, trim: true, index: true },
    subcategory: { type: String, trim: true },
    area: { type: String, trim: true, index: true },
    address: { type: String, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    description: { type: String, trim: true, maxlength: 2000 },
    whatsapp: { type: String, trim: true },
    website: { type: String, trim: true, maxlength: 200 },
    tags: { type: [String], default: [] },                    // extra search words, e.g. "root canal"
    services: { type: [serviceSchema], default: [] },         // products and services (Module 19)
    photos: { type: [String], default: [] },                  // image paths (Module 20)
    logo: { type: String, default: "" },
    hours: { type: [hourSchema], default: [] },               // opening hours (Module 21)
    holidays: { type: [String], default: [] },                // YYYY-MM-DD
    owner: { type: Schema.Types.ObjectId, ref: "User", index: true },

    // Listing approval (Module 29)
    status: { type: String, enum: ["pending", "approved", "rejected", "suspended"], default: "pending", index: true },
    statusReason: { type: String, default: "" },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date,
    statusHistory: [historySchema],
    documents: [documentSchema],                           // uploaded in Business Verification (Module 17)

    isVerified: { type: Boolean, default: false },
    isFeatured: { type: Boolean, default: false },

    // Kept up to date by Review Management (Module 30)
    averageRating: { type: Number, default: 0 },
    reviewCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

businessSchema.index({ createdAt: 1 });

module.exports = mongoose.model("Business", businessSchema);
