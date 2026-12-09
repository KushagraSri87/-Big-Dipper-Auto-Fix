require("dotenv").config();
const dns = require("dns");
dns.setServers(["8.8.8.8", "1.1.1.1"]);
const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");
const { createTwoFilesPatch } = require("diff");
const { runAgent } = require("./agent.service");
const { createTask, setState, getTask, listTasks } = require("./task.store");
const Task = require("./task.model");

const app = express();
app.use(cors());
app.use(express.json());

// List the benchmark repositories the UI can pick from
app.get("/api/benchmarks", (req, res) => {
  res.json(JSON.parse(fs.readFileSync("benchmarks/bugs.json", "utf8")));
});

// Create a task and start the agent in the background
app.post("/api/tasks", async (req, res) => {
  const { title, description, benchmark, file } = req.body || {};

  if (!title || title.length > 100) {
    return res.status(400).json({ error: "Title is required (max 100 characters)" });
  }
  if (!description || description.length < 20 || description.length > 2000) {
    return res.status(400).json({ error: "Description is required (20 to 2000 characters)" });
  }
  if (!benchmark || !file) {
    return res.status(400).json({ error: "Select a repository and a file" });
  }

  // only folders inside benchmarks/ for now
  const repoPath = path.join("benchmarks", path.basename(benchmark));
  if (!fs.existsSync(repoPath)) {
    return res.status(404).json({ error: "Repository not found" });
  }

  const task = await createTask({ title, description, benchmark, file });

  runAgent({
    repoPath,
    bugDescription: description,
    filePaths: [file],
    onState: (state, detail) => setState(task, state, detail),
  })
    .then((r) => {
      let diff = null;
      try {
        const original = fs.readFileSync(path.join(repoPath, file), "utf8");
        const fixed = fs.readFileSync(path.join(r.workDir, file), "utf8");
        diff = createTwoFilesPatch(`a/${file}`, `b/${file}`, original, fixed);
      } catch {}

      const limitation = r.success
        ? ""
        : "Maximum correction attempts reached. Review the unresolved failure.";

      return setState(task, "awaiting_review", r.success ? "checks passed" : limitation, {
        attempts: r.attempts,
        workDir: r.workDir,
        checksPassed: r.success,
        limitation,
        diff,
      });
    })
    .catch((e) => setState(task, "failed", e.message, { error: e.message }));

  res.status(202).json({ id: task.id });
});

// List tasks
app.get("/api/tasks", async (req, res) => {
  const tasks = await listTasks();
  res.json(
    tasks.map((t) => ({
      id: t.id,
      title: t.title,
      benchmark: t.benchmark,
      state: t.state,
      attempts: t.attempts.length,
      createdAt: t.createdAt,
    }))
  );
});

// One task, with its full event timeline
app.get("/api/tasks/:id", async (req, res) => {
  const task = await getTask(req.params.id);
  if (!task) return res.status(404).json({ error: "Task not found" });
  res.json(task);
});

// Human decisions: only allowed while the task is awaiting review
async function decide(req, res, newState, check) {
  const task = await getTask(req.params.id);
  if (!task) return res.status(404).json({ error: "Task not found" });
  if (task.state !== "awaiting_review") {
    return res.status(409).json({ error: "This task is no longer awaiting review" });
  }
  const problem = check && check(task);
  if (problem) return res.status(400).json({ error: problem });

  await setState(task, newState, (req.body && req.body.comment) || "");
  res.json({ id: task.id, state: task.state });
}

app.post("/api/tasks/:id/approve", (req, res) =>
  decide(req, res, "accepted", (t) =>
    t.checksPassed ? null : "Checks did not pass, so this change cannot be approved"
  )
);

app.post("/api/tasks/:id/discard", (req, res) => decide(req, res, "discarded"));

app.post("/api/tasks/:id/request-changes", (req, res) =>
  decide(req, res, "changes_requested", () =>
    req.body && req.body.comment ? null : "Add a comment describing the changes you want"
  )
);

// Any error inside a route becomes a clean JSON reply
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server" });
});

async function start() {
  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI is missing in .env");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("MongoDB connected");

  // tasks that were mid-run when the server stopped can never finish
  await Task.updateMany(
    { state: { $in: ["queued", "retrieving", "testing", "editing", "fixing"] } },
    {
      $set: { state: "failed", error: "Server restarted during the run" },
      $push: { events: { state: "failed", at: new Date(), detail: "Server restarted during the run" } },
    }
  );

  const PORT = process.env.PORT || 4000;
  app.listen(PORT, () => console.log(`API listening on http://localhost:${PORT}`));
}

start().catch((e) => {
  console.error("Startup failed:", e.message);
  process.exit(1);
});