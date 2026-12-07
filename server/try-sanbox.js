const { runTests } = require("./sandbox.service");

runTests("benchmarks/bug-01-empty-cart").then((result) => {
  console.log("passed:", result.passed);
  console.log("duration:", result.durationMs, "ms");
  console.log(result.output);
});