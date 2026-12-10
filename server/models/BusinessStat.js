const mongoose = require("mongoose");
// One row per business per day (Indian date). The public site adds to these counters; owners see them as Analytics.
const schema = new mongoose.Schema({
  business: { type: mongoose.Schema.Types.ObjectId, ref: "Business", required: true },
  day: { type: String, required: true },           // YYYY-MM-DD
  views: { type: Number, default: 0 },
  phoneViews: { type: Number, default: 0 },
  whatsapp: { type: Number, default: 0 },
  enquiries: { type: Number, default: 0 },
});
schema.index({ business: 1, day: 1 }, { unique: true });
module.exports = mongoose.model("BusinessStat", schema);
