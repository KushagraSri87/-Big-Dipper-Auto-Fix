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
## Accounts
- Registration needs an invite code, because a registered user's repository code runs in my sandbox. Passwords are hashed with bcrypt; login gives a 7-day JWT.
- The token is kept in localStorage and sent as a Bearer header. Trade-off: a cross-site-scripting bug could read it. An httpOnly cookie would avoid that but adds CSRF handling.
- Every task and workspace route is scoped to the owner. Someone else's task id returns "not found", never "forbidden", so existence is not revealed.
- Login gives one message for a wrong email and a wrong password, runs a dummy hash for unknown emails, and only accepts strings, which blocks query-operator injection.
- Per user: at most 2 running tasks and 30 tasks a day. The server will not start without a strong JWT secret.
- Until per-user GitHub connections exist, GitHub tasks (which use the server's token) are admin-only.
## GitHub per user
- Each user pastes their own fine-grained token. Classic tokens are refused because they cover every repository. GitHub confirms the token is valid, and the expiry date is read from the response.
- Tokens are encrypted with AES-256-GCM. The user id is bound to the ciphertext, so a stored value copied to another account cannot be decrypted. If TOKEN_ENC_KEY changes, users reconnect.
- The token is decrypted only inside server-side GitHub calls. It is never sent to the browser or the model, never stored on a task, and is removed from every error message.
- Cloning, branch creation and pull requests all use the signed-in user's token, so a user can only touch repositories their own token covers.
- Disconnect deletes the stored token. The server-wide GITHUB_TOKEN and the allow-list were removed.