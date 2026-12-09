const { spawn } = require("child_process");
const path = require("path");
const crypto = require("crypto");

// Turn Jest's JSON report into the four FRS categories
function classify(stdout) {
  try {
    const json = JSON.parse(stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1));
    return {
      ran: true,
      passed: json.numPassedTests,
      failed: json.numFailedTests + json.numRuntimeErrorTestSuites,
      skipped: json.numPendingTests + json.numTodoTests,
      notRun: 0,
    };
  } catch {
    // no readable report: the checks could not run (crash, timeout, missing package.json)
    return { ran: false, passed: 0, failed: 0, skipped: 0, notRun: 1 };
  }
}

function runTests(repoPath, { timeoutMs = 60000 } = {}) {
  return new Promise((resolve) => {
    const start = Date.now();
    const name = `autofix-${crypto.randomUUID().slice(0, 8)}`;
    const args = [
      "run", "--rm", "--name", name,
      "--network", "none",
      "--memory", "512m",
      "--cpus", "1",
      "-v", `${path.resolve(repoPath)}:/app`,
      "autofix-sandbox", "jest", "--ci", "--json",
    ];

    const child = spawn("docker", args);
    let stdout = "";
    let stderr = "";
    let timedOut = false;

    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));

    const timer = setTimeout(() => {
      timedOut = true;
      spawn("docker", ["kill", name]);
    }, timeoutMs);

    child.on("close", (code) => {
      clearTimeout(timer);
      const counts = timedOut ? { ran: false, passed: 0, failed: 0, skipped: 0, notRun: 1 } : classify(stdout);
      resolve({
        passed: code === 0 && !timedOut && counts.ran,
        exitCode: code,
        timedOut,
        counts,
        // with --json, Jest prints its readable report to stderr: this is what the model sees
        output: stderr + (timedOut ? "\n[TIMEOUT: tests took too long]" : ""),
        durationMs: Date.now() - start,
      });
    });
  });
}

module.exports = { runTests };