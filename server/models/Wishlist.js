const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  business: { type: mongoose.Schema.Types.ObjectId, ref: "Business", required: true },
}, { timestamps: true });
schema.index({ user: 1, business: 1 }, { unique: true });
module.exports = mongoose.model("Wishlist", schema);
