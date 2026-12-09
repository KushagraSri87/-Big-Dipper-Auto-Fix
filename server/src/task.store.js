const crypto = require("crypto");

const tasks = new Map(); // in memory for now, MongoDB next

function createTask(fields) {
  const now = new Date().toISOString();
  const task = {
    id: crypto.randomUUID(),
    ...fields,
    state: "queued",
    events: [{ state: "queued", at: now, detail: "" }],
    attempts: [],
    createdAt: now,
  };
  tasks.set(task.id, task);
  return task;
}

// every state change is recorded with a timestamp
function setState(task, state, detail = "") {
  task.state = state;
  task.events.push({ state, at: new Date().toISOString(), detail });
}

const getTask = (id) => tasks.get(id);
const listTasks = () => [...tasks.values()];

module.exports = { createTask, setState, getTask, listTasks };