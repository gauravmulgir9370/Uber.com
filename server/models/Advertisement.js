const mongoose = require("mongoose");

const advertisementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    placement: {
      type: String,
      required: true,
      enum: ["home_banner", "category_page", "search_results", "sidebar"],
      index: true,
    },
    image: { type: String, required: true },            // e.g. "/uploads/ads/ab12cd.jpg"
    linkUrl: { type: String, default: "" },             // where the banner click goes (http/https only)
    advertiser: { type: String, trim: true, maxlength: 80, default: "" }, // free text: business / company name
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    isActive: { type: Boolean, default: true },         // false = paused by admin
    priority: { type: Number, default: 0, min: 0, max: 100 }, // higher shows first when several ads share a placement
    impressions: { type: Number, default: 0 },          // incremented by the public site
    clicks: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Advertisement", advertisementSchema);
