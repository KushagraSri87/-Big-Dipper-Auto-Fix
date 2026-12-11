const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { redact: scrub } = require("./redact");

const API = "https://api.github.com";
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BRANCH_RE = /^[A-Za-z0-9._][A-Za-z0-9._\/-]*$/; // cannot start with "-" (blocks option injection)
const FILE_RE = /^[A-Za-z0-9_.\/-]+$/;
const JS_FILE = /\.(c|m)?js$/i;

const isConfigured = () => Boolean(process.env.GITHUB_TOKEN);

function token() {
  const t = process.env.GITHUB_TOKEN;
  if (!t) throw new Error("GitHub is not connected: GITHUB_TOKEN is missing in .env");
  return t;
}

// everything that could carry a secret goes through the shared redactor
const redact = (text) => scrub(text);

function validateRepo(repo) {
  if (typeof repo !== "string" || !REPO_RE.test(repo) || repo.includes("..")) {
    throw new Error("Repository must look like owner/name");
  }
  const allowed = (process.env.GITHUB_ALLOWED_REPOS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length && !allowed.includes(repo.toLowerCase())) {
    throw new Error("Repository not found or access not granted");
  }
  return repo;
}

function validateBranch(branch) {
  if (typeof branch !== "string" || !BRANCH_RE.test(branch) || branch.includes("..") || branch.length > 100) {
    throw new Error("Branch name is not valid");
  }
  return branch;
}

function validateFilePath(file) {
  const parts = typeof file === "string" ? file.split("/") : [];
  if (
    typeof file !== "string" || !FILE_RE.test(file) || file.length > 200 ||
    file.startsWith("/") || parts.includes("..") || parts.includes(".git")
  ) {
    throw new Error("File path is not valid");
  }
  if (!JS_FILE.test(file)) {
    throw new Error("Only JavaScript files (.js, .mjs, .cjs) can be fixed for now");
  }
  return file;
}

const encPath = (p) => p.split("/").map(encodeURIComponent).join("/");

function friendly(status, data) {
  if (status === 401) return "Could not connect to GitHub, check the token permissions";
  if (status === 403 || status === 404) {
    return "Repository not found or access not granted (check the token's repository and permissions)";
  }
  if (status === 422) return redact(`GitHub rejected the request: ${data.message || "invalid data"}`);
  return redact(`GitHub error ${status}: ${data.message || "unknown"}`);
}

async function gh(pathname, { method = "GET", body } = {}) {
  const res = await fetch(`${API}${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${token()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "big-dipper-autofix",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(friendly(res.status, data));
    err.status = res.status;
    throw err;
  }
  return data;
}

// Checks access and records the exact commit the agent will work on
async function getRepoInfo(repo, branch) {
  validateRepo(repo);
  const info = await gh(`/repos/${repo}`);
  const base = branch ? validateBranch(branch) : info.default_branch;
  const b = await gh(`/repos/${repo}/branches/${encPath(base)}`);
  return { repo: info.full_name, branch: base, baseSha: b.commit.sha };
}

async function listRepos() {
  const data = await gh("/user/repos?per_page=50&sort=updated");
  const allowed = (process.env.GITHUB_ALLOWED_REPOS || "")
    .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return data
    .filter((r) => !allowed.length || allowed.includes(r.full_name.toLowerCase()))
    .map((r) => ({ name: r.full_name, defaultBranch: r.default_branch, private: r.private }));
}

// Shallow clone into a temp folder. The token goes in through git's environment,
// so it is not written into the clone's .git/config.
function cloneRepo({ repo, branch, timeoutMs = 60000 }) {
  validateRepo(repo);
  validateBranch(branch);
  const auth = Buffer.from(`x-access-token:${token()}`).toString("base64");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "autofix-clone-"));

  return new Promise((resolve, reject) => {
    const child = spawn(
      "git",
      [
        "clone", "--depth", "1", "--single-branch",
        "-c", "core.autocrlf=false", // keep the file bytes exactly as in the repo
        "--branch", branch,
        "--", `https://github.com/${repo}.git`, dir,
      ],
      {
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: "0",
          GIT_CONFIG_COUNT: "1",
          GIT_CONFIG_KEY_0: "http.extraheader",
          GIT_CONFIG_VALUE_0: `Authorization: Basic ${auth}`,
        },
      }
    );

    let stderr = "";
    let timedOut = false;
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);

    const fail = (msg) => {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
      reject(new Error(redact(msg)));
    };

    child.on("error", (e) => { clearTimeout(timer); fail(`Could not run git: ${e.message}`); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) return fail(`Cloning ${repo} took too long`);
      if (code !== 0) return fail(`Could not clone ${repo}@${branch}: ${stderr.trim().slice(-300)}`);
      resolve(dir);
    });
  });
}

// New branch from the exact commit the agent worked on, one commit, one pull request. Never merges.
async function createPullRequest({ repo, baseBranch, baseSha, taskId, filePath, content, title, body }) {
  validateRepo(repo);
  validateBranch(baseBranch);
  validateFilePath(filePath);

  const cleanTitle = String(title).replace(/\s+/g, " ").trim().slice(0, 100);
  // unique per attempt, so a retry after a failure never collides with a leftover branch
  const headBranch = `autofix/${String(taskId).slice(-8)}-${Date.now().toString(36)}`;

  await gh(`/repos/${repo}/git/refs`, {
    method: "POST",
    body: { ref: `refs/heads/${headBranch}`, sha: baseSha },
  });

  const current = await gh(`/repos/${repo}/contents/${encPath(filePath)}?ref=${baseSha}`);
  if (Array.isArray(current) || current.type !== "file") {
    throw new Error(`${filePath} is not a file in the repository`);
  }

  await gh(`/repos/${repo}/contents/${encPath(filePath)}`, {
    method: "PUT",
    body: {
      message: `fix: ${cleanTitle}`,
      content: Buffer.from(content, "utf8").toString("base64"),
      sha: current.sha,
      branch: headBranch,
    },
  });

  const pr = await gh(`/repos/${repo}/pulls`, {
    method: "POST",
    body: { title: `AutoFix: ${cleanTitle}`, head: headBranch, base: baseBranch, body },
  });

  return { url: pr.html_url, number: pr.number, branch: headBranch };
}

module.exports = {
  isConfigured, redact, validateRepo, validateBranch, validateFilePath,
  getRepoInfo, listRepos, cloneRepo, createPullRequest,
};