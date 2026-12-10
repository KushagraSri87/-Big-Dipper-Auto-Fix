# Decisions

- Monorepo: engine is built as a CLI first, UI comes later.
- Target repos: Node + Jest only (keeps scope small).
- Patches are whole-file replacements, not diffs, for reliability.
- Every test run happens inside Docker with no network access.
- Jest is baked into the sandbox image so tests run with --network none.
- The agent works on a temp copy of the repo, so original benchmarks are never modified.
- Patch paths are validated to stay inside the work folder.
- Model is openai/gpt-oss-120b on Groq, with whole-file replacement instead of diffs.
- Test files are passed to the model as read-only context, because without them it had to guess expected values (for example "Guest" in bug-04).
- Task states follow the FRS lifecycle; every change is stored with a timestamp. "Planning" is not used because the agent does not plan yet.
- A task whose checks did not pass can be discarded or sent back, but not approved.
2- Node is told to use public DNS servers when connecting to Atlas, because some networks refuse the SRV lookup that mongodb+srv:// needs.
- Tasks that were mid-run when the server stopped are marked failed on startup, because their agent process died with the server.
- If Docker is unreachable, the task fails immediately with an explicit message instead of spending model calls; "not run" is never reported as a failed fix.