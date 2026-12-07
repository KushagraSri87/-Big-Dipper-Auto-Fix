const fs = require("fs");
const path = require("path");

for (const name of fs.readdirSync("benchmarks")) {
  const dir = path.join("benchmarks", name);
  if (!fs.statSync(dir).isDirectory()) continue;

  const pkg = path.join(dir, "package.json");
  if (fs.existsSync(pkg)) {
    console.log("skip (already has package.json):", name);
    continue;
  }
  fs.writeFileSync(
    pkg,
    JSON.stringify({ name, version: "1.0.0", scripts: { test: "jest" } }, null, 2)
  );
  console.log("created package.json:", name);
}