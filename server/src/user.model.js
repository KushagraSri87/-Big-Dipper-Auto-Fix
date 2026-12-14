const mongoose = require("mongoose");

const PLACEHOLDER = "@github-user.invalid"; // a reserved domain that can never be a real address

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 50 },
    passwordHash: { type: String, select: false }, // absent for accounts created with GitHub
    githubId: { type: String, unique: true, sparse: true },
    githubLogin: { type: String, maxlength: 60 },
    role: { type: String, enum: ["user", "admin"], default: "user" },
  },
  { timestamps: true }
);

const User = mongoose.model("User", userSchema);

// GitHub-only accounts get a placeholder email so the existing unique email index keeps working
User.placeholderEmail = (githubId) => `gh-${githubId}${PLACEHOLDER}`;
User.isPlaceholderEmail = (email) => typeof email === "string" && email.endsWith(PLACEHOLDER);

module.exports = User;