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