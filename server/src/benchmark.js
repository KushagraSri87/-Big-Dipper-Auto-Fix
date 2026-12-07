const fs = require("fs");
const path = require("path");
const { runAgent } = require("./agent.service");

(async () => {
  const bugs = JSON.parse(fs.readFileSync("benchmarks/bugs.json", "utf8"));
  const rows = [];

  for (const b of bugs) {
    const start = Date.now();
    console.log(`\n=== ${b.id} ===`);
    let fixed = false;
    let attempts = 0;
    try {
      const r = await runAgent({
        repoPath: path.join("benchmarks", b.id),
        bugDescription: b.description,
        filePaths: [b.file],
      });
      fixed = r.success;
      attempts = r.attempts.length;
    } catch (e) {
      console.log("Error:", e.message);
    }
    rows.push({ bug: b.id, fixed, attempts, seconds: Math.round((Date.now() - start) / 1000) });
  }

  console.table(rows);
  const ok = rows.filter((r) => r.fixed).length;
  console.log(`Fixed ${ok} of ${rows.length}`);
  fs.writeFileSync("benchmarks/results.json", JSON.stringify(rows, null, 2));
})();