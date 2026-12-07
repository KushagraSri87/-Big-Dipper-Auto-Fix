const { spawn } = require("child_process");
const path = require("path");
const crypto = require("crypto");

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
      "autofix-sandbox", "jest", "--ci",
    ];

    const child = spawn("docker", args);
    let output = "";
    let timedOut = false;

    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));

    const timer = setTimeout(() => {
      timedOut = true;
      spawn("docker", ["kill", name]);
    }, timeoutMs);

    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        passed: code === 0 && !timedOut,
        output: timedOut ? output + "\n[TIMEOUT: tests took too long]" : output,
        durationMs: Date.now() - start,
      });
    });
  });
}

module.exports = { runTests };