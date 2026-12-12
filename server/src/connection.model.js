const mongoose = require("mongoose");

const connectionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    login: String, // the GitHub username, shown in Settings
    tokenEnc: { type: String, required: true, select: false }, // encrypted, never loaded unless asked for
    expiresAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("GithubConnection", connectionSchema);