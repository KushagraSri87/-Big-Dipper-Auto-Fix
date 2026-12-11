const fs = require("fs");
const os = require("os");
const path = require("path");
const { runTests } = require("./sandbox.service");
const { generatePatch } = require("./groq.service");
const { redact, findSecrets } = require("./redact");

const MAX_ATTEMPTS = 3;
const MAX_FILE_CHARS = 100000;
const DOCKER_DOWN = "Docker is not running. Start Docker Desktop and try again.";
const JS_FILE = /\.(c|m)?js$/i;
const MISSING_PACKAGE = /Cannot find module '([^'./][^']*)'/;

// Copy the repo to a temp folder so the original is never touched
function copyRepo(src) {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), "autofix-"));
  fs.cpSync(src, dest, {
    recursive: true,
    filter: (p) => !["node_modules", ".git"].includes(path.basename(p)),
  });
  return dest;
}

// Resolve a repo-relative path and refuse anything that ends up outside the work folder,
// including "../" tricks and symlinks that point elsewhere
function safePath(root, rel) {
  const full = path.resolve(root, rel);
  if (!full.startsWith(path.resolve(root) + path.sep)) {
    throw new Error(`Unsafe file path: ${rel}`);
  }
  let real;
  try {
    real = fs.realpathSync(full);
  } catch {
    throw new Error(`File not found in the repository: ${rel}`);
  }
  if (!real.startsWith(fs.realpathSync(root) + path.sep)) {
    throw new Error(`Unsafe file path: ${rel}`);
  }
  return full;
}

function readSafe(root, rel) {
  const content = fs.readFileSync(safePath(root, rel), "utf8");
  if (content.length > MAX_FILE_CHARS) {
    throw new Error(`${rel} is too large to send to the model (limit ${MAX_FILE_CHARS} characters)`);
  }
  return content;
}

// A file the agent will edit is never sent to the model if it appears to contain a secret:
// the model returns the whole file, so a redacted copy would overwrite the real value
function readEditable(root, rel) {
  const content = readSafe(root, rel);
  const found = findSecrets(content);
  if (found.length) {
    throw new Error(
      `${rel} appears to contain a secret (${found.join(", ")}). Remove it and try again, so it is never sent to the model.`
    );
  }
  return content;
}

// Write the model's output with the same line endings as the file it replaces,
// so a one-line fix shows up as a one-line change
function matchEol(newText, referenceText) {
  const lf = newText.replace(/\r\n/g, "\n");
  return /\r\n/.test(referenceText) ? lf.replace(/\n/g, "\r\n") : lf;
}

async function runAgent({ repoPath, bugDescription, filePaths, feedback = "", onState = () => {} }) {
  // Language guard: JavaScript projects only
  for (const p of filePaths) {
    if (!JS_FILE.test(p)) {
      throw new Error(`Only JavaScript files (.js, .mjs, .cjs) can be fixed for now. "${p}" is not supported.`);
    }
  }
  if (!fs.existsSync(path.join(repoPath, "package.json"))) {
    throw new Error(
      "Only JavaScript projects with a package.json and Jest tests are supported. No package.json was found at the top of this repository."
    );
  }

  if (!feedback) onState("retrieving", "copying repository into a task workspace");
  const workDir = copyRepo(repoPath);

  try {
    return await fixInWorkspace({ workDir, bugDescription, filePaths, feedback, onState });
  } catch (e) {
    // nothing to review after a failure, so do not leave the copy behind
    try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
    throw e;
  }
}

async function fixInWorkspace({ workDir, bugDescription, filePaths, feedback, onState }) {
  const attempts = [];
  const allowed = filePaths.map((p) => path.normalize(p));

  // fail early if a selected file is missing or points outside the workspace
  filePaths.forEach((p) => safePath(workDir, p));

  onState("testing", feedback ? "checking the current proposal" : "baseline run before any change");
  let result = await runTests(workDir);
  if (result.dockerDown) throw new Error(DOCKER_DOWN);

  // if the tests cannot run at all, do not ask the model to guess
  const missing = MISSING_PACKAGE.exec(result.output);
  if (missing) {
    throw new Error(
      `The tests need the package "${missing[1]}", which cannot be installed because the sandbox has no network access. AutoFix currently supports projects whose tests need no installed packages.`
    );
  }
  if (!result.counts.ran) {
    throw new Error(
      `The tests could not be run in the sandbox${result.timedOut ? " (timed out)" : ""}, so AutoFix did not change anything. ${result.output.slice(0, 300)}`
    );
  }

  // with reviewer feedback the agent must still work, even if the tests already pass
  if (result.passed && !feedback) {
    return { success: true, attempts, workDir, note: "tests already pass" };
  }
  let testOutput = result.output;

  const safeDescription = redact(bugDescription);
  const description = feedback
    ? `${safeDescription}\n\nA reviewer looked at the previous proposal and asked for these changes:\n${redact(feedback)}\n\nKeep all existing tests passing.`
    : safeDescription;

  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
    onState(i === 1 && !feedback ? "editing" : "fixing", `attempt ${i} of ${MAX_ATTEMPTS}`);

    // Re-read files each time so the model sees its own previous patch
    const files = filePaths.map((p) => ({ path: p, content: readEditable(workDir, p) }));

    // Tests are shown to the model as read-only context (plain files only, no symlinks).
    // Only strong secret patterns are removed here, so test fixtures stay intact.
    const testFiles = fs
      .readdirSync(workDir)
      .filter((f) => f.endsWith(".test.js") && fs.lstatSync(path.join(workDir, f)).isFile())
      .map((f) => ({ path: f, content: redact(readSafe(workDir, f), { strongOnly: true }) }));

    const patch = await generatePatch({ bugDescription: description, files, testFiles, testOutput });

    // The model may only edit the files that were selected
    if (!allowed.includes(path.normalize(patch.path))) {
      const msg = `Rejected: you may only edit ${filePaths.join(", ")}, but you tried to edit ${patch.path}.`;
      attempts.push({ attempt: i, patch, passed: false, output: msg });
      console.log(`Attempt ${i}: rejected (tried to edit ${patch.path}) ❌`);
      testOutput = msg;
      continue;
    }

    const current = files.find((f) => path.normalize(f.path) === path.normalize(patch.path));
    const finalContent = current ? matchEol(patch.content, current.content) : patch.content;
    fs.writeFileSync(safePath(workDir, patch.path), finalContent);

    onState("testing", `attempt ${i} of ${MAX_ATTEMPTS}`);
    result = await runTests(workDir);
    if (result.dockerDown) throw new Error(DOCKER_DOWN);

    attempts.push({
      attempt: i,
      patch,
      passed: result.passed,
      counts: result.counts,
      exitCode: result.exitCode,
      output: result.output,
    });
    console.log(`Attempt ${i}: tests ${result.passed ? "passed ✅" : "failed ❌"}`);

    if (result.passed) return { success: true, attempts, workDir };
    testOutput = result.output;
  }
  return { success: false, attempts, workDir };
}

module.exports = { runAgent };