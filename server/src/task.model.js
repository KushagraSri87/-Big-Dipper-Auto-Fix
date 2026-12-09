const mongoose = require("mongoose");

const eventSchema = new mongoose.Schema(
  { state: String, at: Date, detail: String },
  { _id: false }
);

const taskSchema = new mongoose.Schema(
  {
    title: String,
    description: String,
    benchmark: String,
    file: String,
    state: { type: String, default: "queued" },
    events: [eventSchema],
    attempts: { type: [mongoose.Schema.Types.Mixed], default: [] },
    checksPassed: Boolean,
    limitation: String,
    diff: String,
    workDir: String,
    error: String,
  },
  { timestamps: true, toJSON: { virtuals: true } }
);

module.exports = mongoose.model("Task", taskSchema);