const mongoose = require("mongoose");

// One collection for both levels:
//   parent = null  -> category        (e.g. "Restaurants")
//   parent = <id>  -> subcategory     (e.g. "Pure Veg")
const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true, unique: true, index: true }, // used for SEO URLs later (Module 36)
    description: { type: String, trim: true, maxlength: 300, default: "" },
    parent: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null, index: true },
    isActive: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Category", categorySchema);
