// Creates (or promotes) an admin account in YOUR real database.
//   node scripts/create-admin.js you@example.com "StrongPassword123" "Your Name"
// If the email already exists, that user is made admin and the password is replaced.
require("dotenv").config();
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");

(async () => {
  const [email, password, name = "Admin"] = process.argv.slice(2);
  if (!email || !password) {
    console.error('Usage: node scripts/create-admin.js <email> <password> ["Full Name"]');
    process.exit(1);
  }
  if (password.length < 10) {
    console.error("Please use a password of at least 10 characters.");
    process.exit(1);
  }
  try {
    await connectDB();
    const hash = await bcrypt.hash(password, 12);
    const user = await User.findOneAndUpdate(
      { email: email.trim().toLowerCase() },
      { $set: { password: hash, role: "admin", isBlocked: false, name }, $setOnInsert: { email: email.trim().toLowerCase() } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    console.log(`Admin ready: ${user.email} (id ${user._id})`);
  } catch (err) {
    console.error("Failed:", err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
