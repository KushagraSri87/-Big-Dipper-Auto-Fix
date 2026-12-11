# Decisions

## Engine
- Monorepo; the engine was built as a CLI first and the UI came later.
- Target repos: Node + Jest only, to keep the scope small.
- Patches are whole-file replacements, not diffs, because they were more reliable.
- Model: openai/gpt-oss-120b on Groq. Calls retry on rate limits and re-ask when the reply is not valid JSON.
- Test files are passed to the model as read-only context; without them it had to guess expected values (for example "Guest" in bug-04).
- The agent may only edit the files that were selected. Before this rule, the model worked around a broken test setup by creating a jest.config.js, which hid a harness bug in my benchmark.

## Sandbox and safety
- Every test run happens in Docker with no network, memory and CPU limits and a timeout. Jest is baked into the image.
- The agent works on a temp copy of the repo, so the original is never modified.
- File paths are resolved against the task workspace with symlinks followed; anything outside it is rejected.
- If Docker is unreachable, the task fails at once with a clear message; "not run" is never reported as a failed fix.

## Tasks and review
- Task states follow the FRS lifecycle, with a timestamp for every change. "Planning" is not used because the agent does not plan yet.
- Tasks are stored in MongoDB. Tasks that were mid-run when the server stopped are marked failed on startup.
- A task whose checks did not pass can be discarded or sent back, but never approved.
- Node is told to use public DNS servers for Atlas, because some networks refuse the SRV lookup that mongodb+srv:// needs.

## GitHub
- The token lives only in server env. It is passed to git through environment config, so it is never written into the clone or the URL, and it is stripped from error messages.
- The pull request branch is created from the commit the agent worked on, so GitHub shows a conflict if the base moved, instead of overwriting newer work.
- Approve opens a pull request and never merges. It is blocked when checks did not pass or the agent changed nothing.

## Evaluation
- The 10 benchmark bugs stay in the repo as the evaluation set. My first run showed 18/18, but the harness was broken (missing package.json), so I only report results from the fixed harness.
- Known limit: the sandbox has no network, so npm install cannot run. It works for repos whose tests need no installed packages.
- "Request changes" re-runs the agent from the current proposal with the reviewer's comment. It is bounded to 3 rounds. The diff is always against the original file, and attempts from every round are kept.
- With reviewer feedback the agent works even if the tests already pass; without feedback it changes nothing when the tests pass.
- The model's output is written with the same line endings as the file it replaces, so a one-line fix shows up as a one-line diff (and a one-line pull request) even on Windows files.
- Only JavaScript files in projects with a package.json are accepted; anything else is refused with a clear message instead of failing in a confusing way.
- If the tests need an installable package (the sandbox has no network), the task stops with an explicit message and the model is not asked to guess.
- Secrets are removed from sandbox output, error messages, prompts and the file viewer. A file that is about to be edited and contains a secret is not sent to the model at all, because a redacted copy written back would destroy the real value.
- Sandbox output is capped, so a noisy or hostile repository cannot fill memory or the database.