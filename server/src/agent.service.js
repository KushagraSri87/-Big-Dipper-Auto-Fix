const fs = require("fs");
const os = require("os");
const path = require("path");
const { runTests } = require("./sandbox.service");
const { generatePatch } = require("./groq.service");

const MAX_ATTEMPTS = 3;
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

async function runAgent({ repoPath, bugDescription, filePaths, onState = () => {} }) {
  onState("retrieving", "copying repository into a task workspace");
  const workDir = copyRepo(repoPath);
  const attempts = [];
  const allowed = filePaths.map((p) => path.normalize(p));

  onState("testing", "baseline run before any change");
  let result = await runTests(workDir);
  if (result.dockerDown) throw new Error(DOCKER_DOWN);
  if (result.passed) {
    return { success: true, attempts, workDir, note: "tests already pass" };
  }
  let testOutput = result.output;

  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
    onState(i === 1 ? "editing" : "fixing", `attempt ${i} of ${MAX_ATTEMPTS}`);

    // Re-read files each time so the model sees its own previous patch
    const files = filePaths.map((p) => ({
      path: p,
      content: fs.readFileSync(path.join(workDir, p), "utf8"),
    }));

    // Tests are shown to the model as read-only context
    const testFiles = fs
      .readdirSync(workDir)
      .filter((f) => f.endsWith(".test.js"))
      .map((f) => ({ path: f, content: fs.readFileSync(path.join(workDir, f), "utf8") }));

    const patch = await generatePatch({ bugDescription, files, testFiles, testOutput });

    // Safety 1: the model may only write inside the work folder
    const target = path.resolve(workDir, patch.path);
    if (!target.startsWith(path.resolve(workDir) + path.sep)) {
      throw new Error(`Unsafe patch path: ${patch.path}`);
    }

    // Safety 2: the model may only edit the files we selected
    if (!allowed.includes(path.normalize(patch.path))) {
      const msg = `Rejected: you may only edit ${filePaths.join(", ")}, but you tried to edit ${patch.path}.`;
      attempts.push({ attempt: i, patch, passed: false, output: msg });
      console.log(`Attempt ${i}: rejected (tried to edit ${patch.path}) ❌`);
      testOutput = msg;
      continue;
    }

    fs.writeFileSync(target, patch.content);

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