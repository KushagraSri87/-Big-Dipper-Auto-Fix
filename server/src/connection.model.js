const mongoose = require("mongoose");

const connectionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    githubId: String,
    login: String, // shown in Settings
    accessEnc: { type: String, select: false }, // encrypted, never loaded unless asked for
    accessExpiresAt: Date,
    refreshEnc: { type: String, select: false },
    refreshExpiresAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("GithubConnection", connectionSchema);