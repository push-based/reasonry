# Manual edits to the eval workspace

`evals/workspace/` is `evals/fixtures/legacy-workspace/` after `docs-mcp migrate --execute
--answers evals/fixtures/legacy-workspace.answers.json`, plus the edits listed here. Each edit is
one that `migrate` doesn't make, with the reason. The stage 2 closing test compares the two
workspaces and allows exactly these differences.

| File | Edit | Reason | Commit |
| --- | --- | --- | --- |
| `source/initiatives/test-initiative/decisions/ADR-VT-0008-build-a-second-depot-at-westbrook.md` | In `summary`, replaced "The decision is blocked: the city council hasn't approved buying the land." with "Construction waits on the city council's approval of the land purchase." | The status moved from `blocked` to `accepted` (decision 45, user's answer 2026-11-04), and the summary still called the decision blocked. A migration doesn't rewrite prose. | stage 2, step 2.7 |
