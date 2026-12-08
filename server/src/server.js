const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const { createTwoFilesPatch } = require("diff");
const { runAgent } = require("./agent.service");

const app = express();
app.use(cors());
app.use(express.json());

const runs = new Map(); // in memory for now, MongoDB later

// Start a run
app.post("/api/runs", (req, res) => {
  const { benchmark, bugDescription, file } = req.body;
  if (!benchmark || !bugDescription || !file) {
    return res.status(400).json({ error: "benchmark, bugDescription and file are required" });
  }

  // only allow folders inside benchmarks/ for now
  const repoPath = path.join("benchmarks", path.basename(benchmark));
  if (!fs.existsSync(repoPath)) {
    return res.status(404).json({ error: "benchmark not found" });
  }

  const id = crypto.randomUUID();
  const run = {
    id,
    status: "running",
    bugDescription,
    benchmark,
    file,
    attempts: [],
    createdAt: new Date(),
  };
  runs.set(id, run);

  // run in the background, so the request does not wait
  runAgent({ repoPath, bugDescription, filePaths: [file] })
    .then((r) => {
      run.attempts = r.attempts;
      run.workDir = r.workDir;
      run.status = r.success ? "awaiting_approval" : "tests_failed";

      // build a diff between the original file and the patched copy
      try {
        const original = fs.readFileSync(path.join(repoPath, file), "utf8");
        const fixed = fs.readFileSync(path.join(r.workDir, file), "utf8");
        run.diff = createTwoFilesPatch(`a/${file}`, `b/${file}`, original, fixed);
      } catch (e) {
        run.diff = null;
      }
    })
    .catch((e) => {
      run.status = "error";
      run.error = e.message;
    });

  res.status(202).json({ id });
});

// Get one run
app.get("/api/runs/:id", (req, res) => {
  const run = runs.get(req.params.id);
  if (!run) return res.status(404).json({ error: "run not found" });
  res.json(run);
});

// List all runs
app.get("/api/runs", (req, res) => {
  res.json(
    [...runs.values()].map(({ id, status, benchmark, createdAt }) => ({ id, status, benchmark, createdAt }))
  );
});

// Human approval: only runs that passed the tests can be approved
app.post("/api/runs/:id/approve", (req, res) => {
  const run = runs.get(req.params.id);
  if (!run) return res.status(404).json({ error: "run not found" });
  if (run.status !== "awaiting_approval") {
    return res.status(409).json({ error: `cannot approve a run that is ${run.status}` });
  }
  run.status = "approved"; // PR creation will happen here later
  res.json({ id: run.id, status: run.status });
});

// Reject with optional feedback
app.post("/api/runs/:id/reject", (req, res) => {
  const run = runs.get(req.params.id);
  if (!run) return res.status(404).json({ error: "run not found" });
  if (run.status !== "awaiting_approval") {
    return res.status(409).json({ error: `cannot reject a run that is ${run.status}` });
  }
  run.status = "rejected";
  run.feedback = (req.body && req.body.feedback) || "";
  res.json({ id: run.id, status: run.status });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`API listening on http://localhost:${PORT}`));