const mongoose = require("mongoose");

// One document = one purchase or renewal (like an invoice line).
// A business renewing creates a NEW document that starts when the current one ends.
// Plan name, price and duration are copied here so later plan edits never change old records.
const subscriptionSchema = new mongoose.Schema(
  {
    business: { type: mongoose.Schema.Types.ObjectId, ref: "Business", required: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: "Plan", required: true, index: true },
    planName: { type: String, required: true },
    durationDays: { type: Number, required: true },
    amount: { type: Number, required: true, min: 0 },             // what was actually paid, in rupees
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    paymentMode: { type: String, enum: ["cash", "upi", "bank_transfer", "online", "free"], required: true },
    paymentRef: { type: String, trim: true, maxlength: 80, default: "" }, // UPI ref / cheque no. / gateway id
    status: { type: String, enum: ["active", "cancelled"], default: "active", index: true }, // "expired" is computed from endDate
    cancelledAt: Date,
    cancelReason: { type: String, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

subscriptionSchema.index({ business: 1, endDate: -1 });

module.exports = mongoose.model("Subscription", subscriptionSchema);
