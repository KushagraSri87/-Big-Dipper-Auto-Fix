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
const TOKEN_RE = /^github_pat_[A-Za-z0-9_]{20,255}$/;

// removes the user's own token (plain, and in the encoded form git sends), then every known secret pattern
function redact(text, token) {
  let out = String(text ?? "");
  if (token) {
    const b64 = Buffer.from(`x-access-token:${token}`).toString("base64");
    out = out.split(token).join("[REDACTED]").split(b64).join("[REDACTED]");
  }
  return scrub(out);
}

function validateRepo(repo) {
  if (typeof repo !== "string" || !REPO_RE.test(repo) || repo.includes("..")) {
    throw new Error("Repository must look like owner/name");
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

const headers = (token, extra = {}) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "big-dipper-autofix",
  ...extra,
});

function friendly(status, data, token) {
  if (status === 401) {
    return "GitHub rejected the token. It may have expired or been revoked. Reconnect GitHub in Settings.";
  }
  if (status === 403 || status === 404) {
    return "Repository not found or access not granted. Check that your token covers this repository and has Contents and Pull requests set to Read and write.";
  }
  if (status === 422) return redact(`GitHub rejected the request: ${data.message || "invalid data"}`, token);
  return redact(`GitHub error ${status}: ${data.message || "unknown"}`, token);
}

async function gh(token, pathname, { method = "GET", body } = {}) {
  if (!token) throw new Error("GitHub is not connected. Connect it in Settings first.");
  const res = await fetch(`${API}${pathname}`, {
    method,
    headers: headers(token, body ? { "Content-Type": "application/json" } : {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(friendly(res.status, data, token));
    err.status = res.status;
    throw err;
  }
  return data;
}

// Used when someone connects: the token must be a fine-grained one, and GitHub must accept it
async function verifyToken(token) {
  if (typeof token !== "string" || !TOKEN_RE.test(token)) {
    throw new Error(
      "That is not a fine-grained token. It must start with github_pat_. Classic tokens are not accepted because they cover too much."
    );
  }
  const res = await fetch(`${API}/user`, { headers: headers(token) });
  if (res.status === 401) {
    throw new Error("GitHub rejected this token. Check that it is correct and has not expired.");
  }
  if (!res.ok) throw new Error(`GitHub error ${res.status}`);
  const user = await res.json();

  let expiresAt = null;
  const exp = res.headers.get("github-authentication-token-expiration");
  if (exp) {
    const d = new Date(exp);
    if (!Number.isNaN(d.getTime())) expiresAt = d;
  }
  return { login: user.login, expiresAt };
}

// Checks access and records the exact commit the agent will work on
async function getRepoInfo(token, repo, branch) {
  validateRepo(repo);
  const info = await gh(token, `/repos/${repo}`);
  const base = branch ? validateBranch(branch) : info.default_branch;
  const b = await gh(token, `/repos/${repo}/branches/${encPath(base)}`);
  return { repo: info.full_name, branch: base, baseSha: b.commit.sha };
}

async function listRepos(token) {
  const data = await gh(token, "/user/repos?per_page=100&sort=pushed&affiliation=owner");

  return data
    .filter(
      (r) =>
        !r.fork &&
        !r.archived &&
        !r.disabled &&
        (!r.permissions || r.permissions.push)
    )
    .map((r) => ({
      name: r.full_name,
      defaultBranch: r.default_branch,
      private: r.private,
    }));
}

// Shallow clone into a temp folder. The token goes in through git's environment,
// so it is not written into the clone's .git/config.
function cloneRepo({ token, repo, branch, timeoutMs = 60000 }) {
  validateRepo(repo);
  validateBranch(branch);
  if (!token) return Promise.reject(new Error("GitHub is not connected. Connect it in Settings first."));
  const auth = Buffer.from(`x-access-token:${token}`).toString("base64");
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
      reject(new Error(redact(msg, token)));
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
async function createPullRequest({ token, repo, baseBranch, baseSha, taskId, filePath, content, title, body }) {
  validateRepo(repo);
  validateBranch(baseBranch);
  validateFilePath(filePath);

  const cleanTitle = String(title).replace(/\s+/g, " ").trim().slice(0, 100);
  // unique per attempt, so a retry after a failure never collides with a leftover branch
  const headBranch = `autofix/${String(taskId).slice(-8)}-${Date.now().toString(36)}`;

  await gh(token, `/repos/${repo}/git/refs`, {
    method: "POST",
    body: { ref: `refs/heads/${headBranch}`, sha: baseSha },
  });

  const current = await gh(token, `/repos/${repo}/contents/${encPath(filePath)}?ref=${baseSha}`);
  if (Array.isArray(current) || current.type !== "file") {
    throw new Error(`${filePath} is not a file in the repository`);
  }

  await gh(token, `/repos/${repo}/contents/${encPath(filePath)}`, {
    method: "PUT",
    body: {
      message: `fix: ${cleanTitle}`,
      content: Buffer.from(content, "utf8").toString("base64"),
      sha: current.sha,
      branch: headBranch,
    },
  });

  const pr = await gh(token, `/repos/${repo}/pulls`, {
    method: "POST",
    body: { title: `AutoFix: ${cleanTitle}`, head: headBranch, base: baseBranch, body },
  });

  return { url: pr.html_url, number: pr.number, branch: headBranch };
}

module.exports = {
  redact, validateRepo, validateBranch, validateFilePath,
  verifyToken, getRepoInfo, listRepos, cloneRepo, createPullRequest,
};