const { spawn } = require("child_process");
const path = require("path");
const crypto = require("crypto");
const { redact } = require("./redact");

const NOT_RUN = { ran: false, passed: 0, failed: 0, skipped: 0, notRun: 1 };
const MAX_CAPTURE = 2 * 1024 * 1024; // stop collecting after 2 MB, so a noisy repo cannot fill memory
const MAX_OUTPUT = 20000; // what we store, show and send to the model

// secrets out first, then shorten very long output (keep the start and the end)
function clean(text) {
  const safe = redact(text);
  if (safe.length <= MAX_OUTPUT) return safe;
  const half = MAX_OUTPUT / 2;
  return `${safe.slice(0, half)}\n... [output shortened] ...\n${safe.slice(-half)}`;
}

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
    return { ...NOT_RUN };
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

    child.stdout.on("data", (d) => { if (stdout.length < MAX_CAPTURE) stdout += d; });
    child.stderr.on("data", (d) => { if (stderr.length < MAX_CAPTURE) stderr += d; });

    const timer = setTimeout(() => {
      timedOut = true;
      spawn("docker", ["kill", name]);
    }, timeoutMs);

    child.on("error", (e) => {
      // the docker command itself could not start
      clearTimeout(timer);
      resolve({
        passed: false,
        exitCode: null,
        timedOut: false,
        dockerDown: true,
        counts: { ...NOT_RUN },
        output: `Could not start Docker: ${e.message}`,
        durationMs: Date.now() - start,
      });
    });

    child.on("close", (code) => {
      clearTimeout(timer);

      // Docker itself is unreachable: say so instead of pretending the tests failed
      const dockerDown =
        /failed to connect to the docker api|cannot connect to the docker daemon|error during connect/i.test(stderr);
      if (dockerDown) {
        return resolve({
          passed: false,
          exitCode: code,
          timedOut: false,
          dockerDown: true,
          counts: { ...NOT_RUN },
          output: clean(stderr),
          durationMs: Date.now() - start,
        });
      }

      const counts = timedOut ? { ...NOT_RUN } : classify(stdout);
      resolve({
        passed: code === 0 && !timedOut && counts.ran,
        exitCode: code,
        timedOut,
        dockerDown: false,
        counts,
        // with --json, Jest prints its readable report to stderr: this is what the model sees
        output: clean(stderr) + (timedOut ? "\n[TIMEOUT: tests took too long]" : ""),
        durationMs: Date.now() - start,
      });
    });
  });
}

module.exports = { runTests };