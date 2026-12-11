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
const github = require("./github.service");
const { createTask, setState, getTask, listTasks } = require("./task.store");
const Task = require("./task.model");

const MAX_ROUNDS = 3; // the first run plus up to two rounds of reviewer feedback

const app = express();
app.use(cors());
app.use(express.json());
app.use(require("./workspace.routes"));

const approving = new Set(); // stops a double click from opening two pull requests
const rerunning = new Set(); // stops a double click from starting two re-runs

// Demo repositories the form can pick from
app.get("/api/benchmarks", (req, res) => {
  res.json(JSON.parse(fs.readFileSync("benchmarks/bugs.json", "utf8")));
});

// The token never leaves the server: the browser only learns whether it exists
app.get("/api/github/status", (req, res) => {
  res.json({ connected: github.isConfigured() });
});

app.get("/api/github/repos", async (req, res) => {
  try {
    res.json(await github.listRepos());
  } catch {
    res.json([]);
  }
});

// Create a task and start the agent in the background
app.post("/api/tasks", async (req, res) => {
  const { title, description, source = "demo", benchmark, repo, branch, file } = req.body || {};

  if (!title || title.length > 100) {
    return res.status(400).json({ error: "Title is required (max 100 characters)" });
  }
  if (!description || description.length < 20 || description.length > 2000) {
    return res.status(400).json({ error: "Description is required (20 to 2000 characters)" });
  }

  let demoPath = null;
  let extra;
  try {
    github.validateFilePath(file);

    if (source === "github") {
      const info = await github.getRepoInfo(repo, branch || undefined);
      extra = { source: "github", repo: info.repo, branch: info.branch, baseSha: info.baseSha };
    } else {
      if (!benchmark) return res.status(400).json({ error: "Select a repository" });
      demoPath = path.join("benchmarks", path.basename(benchmark));
      if (!fs.existsSync(demoPath)) return res.status(404).json({ error: "Repository not found" });
      extra = { source: "demo", benchmark };
    }
  } catch (e) {
    return res.status(400).json({ error: github.redact(e.message) });
  }

  const task = await createTask({ title, description, file, ...extra });

  (async () => {
    let clonePath = null;
    try {
      let startPath = demoPath;
      if (task.source === "github") {
        await setState(task, "retrieving", `cloning ${task.repo}@${task.branch}`);
        clonePath = await github.cloneRepo({ repo: task.repo, branch: task.branch });
        startPath = clonePath;
      }

      const r = await runAgent({
        repoPath: startPath,
        bugDescription: description,
        filePaths: [file],
        onState: (state, detail) => setState(task, state, detail),
      });

      let diff = null;
      let originalContent = null;
      let fixedContent = null;
      let changed = false;
      try {
        originalContent = fs.readFileSync(path.join(startPath, file), "utf8");
        fixedContent = fs.readFileSync(path.join(r.workDir, file), "utf8");
        changed = fixedContent !== originalContent;
        diff = createTwoFilesPatch(`a/${file}`, `b/${file}`, originalContent, fixedContent);
      } catch {}

      const limitation = r.success
        ? ""
        : "Maximum correction attempts reached. Review the unresolved failure.";
      const detail = r.note
        ? "tests already pass, no change was made"
        : r.success ? "checks passed" : limitation;

      await setState(task, "awaiting_review", detail, {
        attempts: r.attempts,
        workDir: r.workDir,
        checksPassed: r.success,
        limitation,
        diff,
        changed,
        originalContent,
        fixedContent,
      });
    } catch (e) {
      const msg = github.redact(e.message);
      await setState(task, "failed", msg, { error: msg });
    } finally {
      // the diff is already saved, so the clone is no longer needed
      if (clonePath) {
        try { fs.rmSync(clonePath, { recursive: true, force: true }); } catch {}
      }
    }
  })();

  res.status(202).json({ id: task.id });
});

// List tasks
app.get("/api/tasks", async (req, res) => {
  const tasks = await listTasks();
  res.json(
    tasks.map((t) => ({
      id: t.id,
      title: t.title,
      source: t.source,
      repository: t.repo || t.benchmark,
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

// Approve: for GitHub tasks this opens a pull request. It never merges.
app.post("/api/tasks/:id/approve", async (req, res) => {
  const task = await getTask(req.params.id);
  if (!task) return res.status(404).json({ error: "Task not found" });
  if (task.state !== "awaiting_review") {
    return res.status(409).json({ error: "This task is no longer awaiting review" });
  }
  if (!task.checksPassed) {
    return res.status(400).json({ error: "Checks did not pass, so this change cannot be approved" });
  }
  if (approving.has(task.id)) {
    return res.status(409).json({ error: "This task is already being approved" });
  }

  approving.add(task.id);
  try {
    if (task.source === "github") {
      if (!task.changed) {
        return res.status(400).json({ error: "The agent made no changes, so there is nothing to open a pull request for" });
      }
      const last = task.attempts[task.attempts.length - 1];
      const c = (last && last.counts) || { passed: 0, failed: 0, skipped: 0, notRun: 0 };
      const body =
        `${task.description}\n\n---\n` +
        `Opened by Big Dipper AutoFix after human approval.\n` +
        `- Attempts used: ${task.attempts.length}\n` +
        `- Review rounds: ${task.round || 1}\n` +
        `- Tests: ${c.passed} passed, ${c.failed} failed, ${c.skipped} skipped, ${c.notRun} not run\n\n` +
        `This change was generated by an AI agent. Review it before merging. AutoFix never merges.`;

      const pr = await github.createPullRequest({
        repo: task.repo,
        baseBranch: task.branch,
        baseSha: task.baseSha,
        taskId: task.id,
        filePath: task.file,
        content: task.fixedContent,
        title: task.title,
        body,
      });

      await setState(task, "accepted", `pull request #${pr.number} opened`, {
        prUrl: pr.url,
        prNumber: pr.number,
        headBranch: pr.branch,
      });
    } else {
      await setState(task, "accepted", (req.body && req.body.comment) || "");
    }
    res.json({ id: task.id, state: task.state, prUrl: task.prUrl });
  } catch (e) {
    // the task stays in awaiting_review, so the owner can try again
    res.status(502).json({ error: github.redact(e.message) });
  } finally {
    approving.delete(task.id);
  }
});

// Request changes: record the comment, then run the agent again from the current proposal.
// Bounded: the first run plus at most (MAX_ROUNDS - 1) rounds of feedback.
app.post("/api/tasks/:id/request-changes", async (req, res) => {
  const task = await getTask(req.params.id);
  if (!task) return res.status(404).json({ error: "Task not found" });
  if (task.state !== "awaiting_review") {
    return res.status(409).json({ error: "This task is no longer awaiting review" });
  }

  const comment = String((req.body && req.body.comment) || "").trim();
  if (!comment) {
    return res.status(400).json({ error: "Add a comment describing the changes you want" });
  }
  if (comment.length > 1000) {
    return res.status(400).json({ error: "Comment is too long (max 1000 characters)" });
  }
  if ((task.round || 1) >= MAX_ROUNDS) {
    return res.status(400).json({
      error: `Maximum review rounds reached (${MAX_ROUNDS}). Discard this task or start a new one.`,
    });
  }
  if (task.originalContent == null) {
    return res.status(400).json({ error: "This task was created before re-runs were supported. Start a new task." });
  }
  if (!task.workDir || !fs.existsSync(task.workDir)) {
    return res.status(410).json({ error: "The task workspace is no longer available. Start a new task." });
  }
  if (rerunning.has(task.id)) {
    return res.status(409).json({ error: "This task is already being re-run" });
  }
  rerunning.add(task.id);

  const round = (task.round || 1) + 1;
  const prevWorkDir = task.workDir;
  const prevAttempts = task.attempts || [];

  // both states are saved before we reply, so the page never sees a half-way state
  await setState(task, "changes_requested", comment);
  await setState(task, "fixing", `re-running with your feedback (round ${round} of ${MAX_ROUNDS})`, { round });

  (async () => {
    try {
      const r = await runAgent({
        repoPath: prevWorkDir,
        bugDescription: task.description,
        filePaths: [task.file],
        feedback: comment,
        onState: (state, detail) => setState(task, state, detail),
      });

      // keep the history of every round, numbered continuously
      const offset = prevAttempts.length;
      const attempts = [
        ...prevAttempts,
        ...r.attempts.map((a) => ({ ...a, attempt: a.attempt + offset, round })),
      ];

      let diff = null;
      let fixedContent = null;
      let changed = false;
      try {
        fixedContent = fs.readFileSync(path.join(r.workDir, task.file), "utf8");
        changed = fixedContent !== task.originalContent;
        // always compare with the original file, not with the previous proposal
        diff = createTwoFilesPatch(`a/${task.file}`, `b/${task.file}`, task.originalContent, fixedContent);
      } catch {}

      const limitation = r.success
        ? ""
        : "Maximum correction attempts reached. Review the unresolved failure.";

      await setState(task, "awaiting_review", r.success ? "checks passed" : limitation, {
        attempts,
        workDir: r.workDir,
        checksPassed: r.success,
        limitation,
        diff,
        changed,
        fixedContent,
      });

      // the new workspace replaces the old one
      if (prevWorkDir !== r.workDir) {
        try { fs.rmSync(prevWorkDir, { recursive: true, force: true }); } catch {}
      }
    } catch (e) {
      const msg = github.redact(e.message);
      await setState(task, "failed", msg, { error: msg });
    } finally {
      rerunning.delete(task.id);
    }
  })();

  res.status(202).json({ id: task.id, state: task.state, round });
});

// Discard: only allowed while the task is awaiting review
app.post("/api/tasks/:id/discard", async (req, res) => {
  const task = await getTask(req.params.id);
  if (!task) return res.status(404).json({ error: "Task not found" });
  if (task.state !== "awaiting_review") {
    return res.status(409).json({ error: "This task is no longer awaiting review" });
  }
  await setState(task, "discarded", (req.body && req.body.comment) || "");
  res.json({ id: task.id, state: task.state });
});

// Any error inside a route becomes a clean JSON reply
app.use((err, req, res, next) => {
  console.error(github.redact(err.stack || err.message));
  res.status(500).json({ error: "Something went wrong on the server" });
});

async function start() {
  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI is missing in .env");
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("MongoDB connected");
  console.log(github.isConfigured() ? "GitHub token found" : "GitHub not connected (no GITHUB_TOKEN)");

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