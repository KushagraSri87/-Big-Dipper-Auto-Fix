const express = require("express");
const fs = require("fs");
const path = require("path");
const { getTask } = require("./task.store");
const { redact } = require("./redact");

const router = express.Router();

const SKIP_DIRS = new Set(["node_modules", ".git"]);
const MAX_FILES = 300;
const MAX_VIEW_BYTES = 200 * 1024;
// files that look like secrets are never listed or shown
const SECRET_RE = /^\.env(\..*)?$|\.pem$|\.key$|\.p12$|\.pfx$|^id_(rsa|dsa|ecdsa|ed25519)$|^\.npmrc$/i;
const looksSecret = (name) => SECRET_RE.test(name);

// Resolve a path inside the workspace; refuse "../" tricks and symlinks that point outside
function resolveInside(root, rel) {
  if (typeof rel !== "string" || !rel || rel.length > 300 || rel.includes("\0")) {
    throw new Error("invalid path");
  }
  const base = path.resolve(root);
  const full = path.resolve(base, rel);
  if (!full.startsWith(base + path.sep)) throw new Error("outside workspace");

  const real = fs.realpathSync(full); // throws if the file does not exist
  if (!real.startsWith(fs.realpathSync(base) + path.sep)) throw new Error("outside workspace");
  if (looksSecret(path.basename(real))) throw new Error("not allowed");
  return real;
}

function listFiles(root) {
  const files = [];
  let excluded = 0;
  let truncated = false;

  (function walk(dir) {
    if (truncated) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (truncated) return;
      if (e.isSymbolicLink()) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(full);
      } else if (e.isFile()) {
        if (looksSecret(e.name)) { excluded++; continue; }
        if (files.length >= MAX_FILES) { truncated = true; return; }
        files.push(path.relative(root, full).split(path.sep).join("/"));
      }
    }
  })(root);

  return { files, excluded, truncated };
}

async function workspaceOf(req, res) {
  const task = await getTask(req.params.id, req.user.id);
  if (!task) {
    res.status(404).json({ error: "Task not found" });
    return null;
  }
  if (!task.workDir || !fs.existsSync(task.workDir)) {
    res.status(410).json({ error: "The task workspace is no longer available" });
    return null;
  }
  return task;
}

// File list of the task workspace (the repository with the agent's change applied)
router.get("/api/tasks/:id/files", async (req, res) => {
  const task = await workspaceOf(req, res);
  if (!task) return;
  res.json({ ...listFiles(task.workDir), changedFile: task.file });
});

// Content of one file (read only, secrets removed)
router.get("/api/tasks/:id/file", async (req, res) => {
  const task = await workspaceOf(req, res);
  if (!task) return;

  try {
    const real = resolveInside(task.workDir, req.query.path);
    const stat = fs.statSync(real);
    if (!stat.isFile()) throw new Error("not a file");
    if (stat.size > MAX_VIEW_BYTES) {
      return res.status(413).json({ error: "File is too large to preview" });
    }
    const buf = fs.readFileSync(real);
    if (buf.includes(0)) {
      return res.status(415).json({ error: "Binary files cannot be previewed" });
    }
    res.json({
      path: req.query.path,
      content: redact(buf.toString("utf8")),
      modified: path.normalize(req.query.path) === path.normalize(task.file),
    });
  } catch {
    // one generic message, so the reply never reveals folder layout
    res.status(400).json({ error: "File not found or not allowed" });
  }
});

module.exports = router;