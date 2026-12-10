const mongoose = require("mongoose");

// NOTE FOR THE TEAM: your login/registration module (Module 9/10) owns this model.
// The admin panel only needs these fields: name, email, phone, role, isBlocked, blockedReason, createdAt.
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    phone: { type: String, trim: true, default: "" },
    password: { type: String, select: false },            // bcrypt hash; never returned by queries unless asked
    role: { type: String, enum: ["customer", "business", "staff", "admin"], default: "customer", index: true },
    isBlocked: { type: Boolean, default: false },
    blockedReason: { type: String, default: "" },
  },
  { timestamps: true }
);

userSchema.index({ createdAt: 1 });

module.exports = mongoose.model("User", userSchema);
