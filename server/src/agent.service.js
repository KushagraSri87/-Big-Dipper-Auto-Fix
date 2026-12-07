const fs = require("fs");
const os = require("os");
const path = require("path");
const { runTests } = require("./sandbox.service");
const { generatePatch } = require("./groq.service");

const MAX_ATTEMPTS = 3;

// Copy the repo to a temp folder so the original is never touched
function copyRepo(src) {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), "autofix-"));
  fs.cpSync(src, dest, {
    recursive: true,
    filter: (p) => !["node_modules", ".git"].includes(path.basename(p)),
  });
  return dest;
}

async function runAgent({ repoPath, bugDescription, filePaths }) {
  const workDir = copyRepo(repoPath);
  const attempts = [];

  let result = await runTests(workDir);
  if (result.passed) return { success: true, attempts, workDir, note: "tests already pass" };
  let testOutput = result.output;

  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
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

    // Safety: the model may only write inside the work folder
    const target = path.resolve(workDir, patch.path);
    if (!target.startsWith(path.resolve(workDir) + path.sep)) {
      throw new Error(`Unsafe patch path: ${patch.path}`);
    }
    fs.writeFileSync(target, patch.content);

    result = await runTests(workDir);
    attempts.push({ attempt: i, patch, passed: result.passed, output: result.output });
    console.log(`Attempt ${i}: tests ${result.passed ? "passed ✅" : "failed ❌"}`);

    if (result.passed) return { success: true, attempts, workDir };
    testOutput = result.output;
  }
  return { success: false, attempts, workDir };
}

module.exports = { runAgent };