const fs = require("fs");
const os = require("os");
const path = require("path");
const { runTests } = require("./sandbox.service");
const { generatePatch } = require("./groq.service");

const MAX_ATTEMPTS = 3;
const MAX_FILE_CHARS = 100000;
const DOCKER_DOWN = "Docker is not running. Start Docker Desktop and try again.";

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

// Write the model's output with the same line endings as the file it replaces,
// so a one-line fix shows up as a one-line change
function matchEol(newText, referenceText) {
  const lf = newText.replace(/\r\n/g, "\n");
  return /\r\n/.test(referenceText) ? lf.replace(/\n/g, "\r\n") : lf;
}

async function runAgent({ repoPath, bugDescription, filePaths, feedback = "", onState = () => {} }) {
  if (!feedback) onState("retrieving", "copying repository into a task workspace");
  const workDir = copyRepo(repoPath);
  const attempts = [];
  const allowed = filePaths.map((p) => path.normalize(p));

  // fail early if a selected file is missing or points outside the workspace
  filePaths.forEach((p) => safePath(workDir, p));

  onState("testing", feedback ? "checking the current proposal" : "baseline run before any change");
  let result = await runTests(workDir);
  if (result.dockerDown) throw new Error(DOCKER_DOWN);

  // with reviewer feedback the agent must still work, even if the tests already pass
  if (result.passed && !feedback) {
    return { success: true, attempts, workDir, note: "tests already pass" };
  }
  let testOutput = result.output;

  const description = feedback
    ? `${bugDescription}\n\nA reviewer looked at the previous proposal and asked for these changes:\n${feedback}\n\nKeep all existing tests passing.`
    : bugDescription;

  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
    onState(i === 1 && !feedback ? "editing" : "fixing", `attempt ${i} of ${MAX_ATTEMPTS}`);

    // Re-read files each time so the model sees its own previous patch
    const files = filePaths.map((p) => ({ path: p, content: readSafe(workDir, p) }));

    // Tests are shown to the model as read-only context (plain files only, no symlinks)
    const testFiles = fs
      .readdirSync(workDir)
      .filter((f) => f.endsWith(".test.js") && fs.lstatSync(path.join(workDir, f)).isFile())
      .map((f) => ({ path: f, content: readSafe(workDir, f) }));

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