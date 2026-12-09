const mongoose = require("mongoose");
const Task = require("./task.model");

const queues = new WeakMap();

async function createTask(fields) {
  return Task.create({
    ...fields,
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

async function getTask(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  return Task.findById(id);
}

const listTasks = () => Task.find().sort({ createdAt: -1 });

module.exports = { createTask, setState, getTask, listTasks };