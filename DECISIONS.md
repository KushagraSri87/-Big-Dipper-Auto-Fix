# Decisions

- Monorepo: engine is built as a CLI first, UI comes later.
- Target repos: Node + Jest only (keeps scope small).
- Patches are whole-file replacements, not diffs, for reliability.
- Every test run happens inside Docker with no network access.
- Jest is baked into the sandbox image so tests run with --network none.