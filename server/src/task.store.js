const mongoose = require("mongoose");
const Task = require("./task.model");

const queues = new WeakMap();

async function createTask(fields, ownerId) {
  if (!ownerId) throw new Error("A task needs an owner");
  return Task.create({
    ...fields,
    owner: ownerId,
    state: "queued",
    events: [{ state: "queued", at: new Date(), detail: "" }],
  });
}

// Records the state change with a timestamp; optional fields are saved in the same step.
// Calls for one task run one after another.
function setState(task, state, detail = "", fields = {}) {
  const prev = queues.get(task) || Promise.resolve();
  const next = prev
    .then(async () => {
      task.set(fields);
      task.state = state;
      task.events.push({ state, at: new Date(), detail });
      await task.save();
    })
    .catch((e) => console.error("Could not save task:", e.message));
  queues.set(task, next);
  return next;
}

// A task is only returned to its owner. Anyone else gets null, which the routes
// answer with "not found", so the existence of other people's tasks is never revealed.
async function getTask(id, ownerId) {
  if (!ownerId || !mongoose.isValidObjectId(id)) return null;
  return Task.findOne({ _id: id, owner: ownerId });
}

function listTasks(ownerId) {
  if (!ownerId) throw new Error("An owner is required");
  return Task.find({ owner: ownerId }).sort({ createdAt: -1 });
}

module.exports = { createTask, setState, getTask, listTasks };