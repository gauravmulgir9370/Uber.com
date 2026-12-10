const mongoose = require("mongoose");

// A paid plan a business can buy. (Free listings need no plan.)
const planSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    description: { type: String, trim: true, maxlength: 200, default: "" },
    price: { type: Number, required: true, min: 0 },              // in rupees
    durationDays: { type: Number, required: true, min: 1, max: 3650 },
    features: { type: [String], default: [] },                    // shown on the pricing page
    featuredListing: { type: Boolean, default: false },           // plan includes featured placement (used by Module 39)
    isActive: { type: Boolean, default: true },                   // inactive = cannot be sold, old subscriptions keep working
  },
  { timestamps: true }
);

module.exports = mongoose.model("Plan", planSchema);
