# Manual edits to the eval workspace

`evals/workspace/` is `evals/fixtures/legacy-workspace/` after `docs-mcp migrate --execute
--answers evals/fixtures/legacy-workspace.answers.json`, plus the edits listed here. Each edit is
one that `migrate` doesn't make, with the reason. A file an edit adds is absent from the migrated
fixture, and a file an edit deletes is present in it. `tests/eval-workspace.test.ts` compares the two workspaces and allows exactly these
differences.

| File | Edit | Reason | Commit |
| --- | --- | --- | --- |
| `source/initiatives/test-initiative/decisions/ADR-VT-0008-build-a-second-depot-at-westbrook.md` | In `summary`, replaced "The decision is blocked: the city council hasn't approved buying the land." with "Construction waits on the city council's approval of the land purchase." | The status moved from `blocked` to `accepted` (decision 45, user's answer 2026-11-04), and the summary still called the decision blocked. A migration doesn't rewrite prose. | stage 2, step 2.7 |
| `source/initiatives/test-initiative/decisions/ADR-VT-0009-return-to-service-checks-what-runs-when-and-who-is-answerable.md` | Added the document | The self-consistency eval moved its planted defects and held tensions into the test initiative (decision 35). | stage 4, step 4.2 |
| `source/initiatives/test-initiative/proposals/RFC-VT-0004-should-return-to-service-checks-move-into-the-work-order.md` | Added the document | The self-consistency eval moved its planted defects and held tensions into the test initiative (decision 35). | stage 4, step 4.2 |
| `source/initiatives/test-initiative/evidence/EVID-VT-0007-return-to-service-check-coverage-a-census-of-300-network-assets.md` | Added the document | The self-consistency eval moved its planted defects and held tensions into the test initiative (decision 35). | stage 4, step 4.2 |
| `.mcp.json` | Deleted the file | The plugin starts its own `docs-mcp` server, and npx finds the engine the repository root depends on. A second, local server gave the agent two sets of the same tools. | stage 6, step 6.1 |
