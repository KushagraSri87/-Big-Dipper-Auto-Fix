const fs = require("fs");
const path = require("path");
const { runAgent } = require("./agent.service");

const RUNS = 3;

(async () => {
  const bugs = JSON.parse(fs.readFileSync("benchmarks/bugs.json", "utf8"));
  const stats = {};
  const failures = [];

  for (const b of bugs) {
    stats[b.id] = { bug: b.id, fixed: 0, failed: 0, errors: 0, firstTry: 0, totalAttempts: 0 };
  }

  for (let run = 1; run <= RUNS; run++) {
    console.log(`\n##### RUN ${run} of ${RUNS} #####`);
    for (const b of bugs) {
      console.log(`=== ${b.id} ===`);
      const s = stats[b.id];
      try {
        const r = await runAgent({
          repoPath: path.join("benchmarks", b.id),
          bugDescription: b.description,
          filePaths: [b.file],
        });
        s.totalAttempts += r.attempts.length;
        if (r.success) {
          s.fixed++;
          if (r.attempts.length <= 1) s.firstTry++;
        } else {
          s.failed++;
          const last = r.attempts[r.attempts.length - 1];
          failures.push({ bug: b.id, run, patch: last.patch, testOutput: last.output });
        }
      } catch (e) {
        console.log("Error:", e.message);
        s.errors++;
        failures.push({ bug: b.id, run, error: e.message });
      }
    }
  }

  const rows = Object.values(stats).map((s) => ({
    bug: s.bug,
    fixed: `${s.fixed}/${RUNS}`,
    firstTry: s.firstTry,
    failed: s.failed,
    errors: s.errors,
  }));
  console.table(rows);

  const vals = Object.values(stats);
  const fixed = vals.reduce((a, s) => a + s.fixed, 0);
  const failed = vals.reduce((a, s) => a + s.failed, 0);
  const errors = vals.reduce((a, s) => a + s.errors, 0);
  console.log(`Fixed ${fixed}, not fixed ${failed}, errors ${errors}, out of ${fixed + failed + errors} runs`);

  fs.writeFileSync("benchmarks/results.json", JSON.stringify(rows, null, 2));
  fs.writeFileSync("benchmarks/failures.json", JSON.stringify(failures, null, 2));
  console.log("Details saved to benchmarks/failures.json");
})();