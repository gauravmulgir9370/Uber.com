const mongoose = require("mongoose");
const { Schema } = mongoose;

// NOTE FOR THE TEAM: created by the public site (Module 13), answered by business owners (Module 22).
const enquirySchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: "Business", index: true },
    user: { type: Schema.Types.ObjectId, ref: "User" },     // optional: guests can send enquiries
    name: { type: String, trim: true, maxlength: 80 },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    message: { type: String, trim: true, maxlength: 2000 },
    status: { type: String, enum: ["new", "contacted", "closed"], default: "new", index: true }, // the owner updates this
    isSpam: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

enquirySchema.index({ createdAt: -1 });

module.exports = mongoose.model("Enquiry", enquirySchema);
