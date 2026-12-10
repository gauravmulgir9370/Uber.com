const mongoose = require("mongoose");
const { Schema } = mongoose;

// NOTE FOR THE TEAM: created by customers (Module 14). The public site must show only status "approved",
// and when a user reports a review it should do:  $push reports + $inc reportCount: 1
const reviewSchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User" },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 2000 },
    photos: [String],                                       // image URLs

    status: { type: String, enum: ["pending", "approved", "removed"], default: "pending", index: true },
    reports: [
      new Schema({ by: { type: Schema.Types.ObjectId, ref: "User" }, reason: String, at: { type: Date, default: Date.now } }, { _id: false }),
    ],
    reportCount: { type: Number, default: 0, index: true },

    reply: { text: { type: String, maxlength: 500 }, at: Date },   // owner's answer (Module 23)
    moderationReason: { type: String, default: "" },
    moderatedBy: { type: Schema.Types.ObjectId, ref: "User" },
    moderatedAt: Date,
    moderationLog: [
      new Schema(
        { action: String, reason: String, by: { type: Schema.Types.ObjectId, ref: "User" }, at: { type: Date, default: Date.now } },
        { _id: false }
      ),
    ],
  },
  { timestamps: true }
);

// one review per customer per business
reviewSchema.index({ business: 1, user: 1 }, { unique: true, partialFilterExpression: { user: { $exists: true } } });

module.exports = mongoose.model("Review", reviewSchema);
