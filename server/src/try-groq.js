const fs = require("fs");
const path = require("path");
const { runTests } = require("./sandbox.service");
const { generatePatch } = require("./groq.service");

(async () => {
  const repo = "benchmarks/bug-01-empty-cart";
  const content = fs.readFileSync(path.join(repo, "cart.js"), "utf8");

  const test = await runTests(repo);
  console.log("Before fix, passed:", test.passed);

  const patch = await generatePatch({
    bugDescription: "calculateDiscount crashes for an empty cart",
    files: [{ path: "cart.js", content }],
    testOutput: test.output,
  });

  console.log("Patch for:", patch.path);
  console.log(patch.content);
})();