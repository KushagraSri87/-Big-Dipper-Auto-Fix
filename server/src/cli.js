const { runAgent } = require("./agent.service");

const [repoPath, bugDescription, files] = process.argv.slice(2);

if (!repoPath || !bugDescription || !files) {
  console.log('Usage: node server/src/cli.js <repoPath> "<bug description>" <file1,file2>');
  process.exit(1);
}

runAgent({ repoPath, bugDescription, filePaths: files.split(",") }).then((r) => {
  if (!r.success) {
    for (const a of r.attempts) {
      console.log(`\n--- Attempt ${a.attempt}: patch for ${a.patch.path} ---`);
      console.log(a.patch.content);
      console.log(`--- Attempt ${a.attempt}: test output ---`);
      console.log(a.output);
    }
  }
  console.log(r.success ? "\nResult: FIXED" : "\nResult: NOT FIXED");
  console.log("Fixed copy is in:", r.workDir);
});