const mongoose = require("mongoose");

const eventSchema = new mongoose.Schema(
  { state: String, at: Date, detail: String },
  { _id: false }
);

const taskSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    title: String,
    description: String,
    source: { type: String, default: "demo" }, // "demo" or "github"
    benchmark: String,
    repo: String,
    branch: String,
    baseSha: String,
    file: String,
    state: { type: String, default: "queued" },
    round: { type: Number, default: 1 }, // 1 = first run, +1 for every round of reviewer feedback
    events: [eventSchema],
    attempts: { type: [mongoose.Schema.Types.Mixed], default: [] },
    checksPassed: Boolean,
    limitation: String,
    diff: String,
    changed: Boolean,
    originalContent: String,
    fixedContent: String,
    workDir: String,
    error: String,
    prUrl: String,
    prNumber: Number,
    headBranch: String,
  },
  { timestamps: true, toJSON: { virtuals: true } }
);

module.exports = mongoose.model("Task", taskSchema);