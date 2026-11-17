# Manual edits to the eval workspace

`evals/workspace/` is `evals/fixtures/legacy-workspace/` after `wikiphant migrate --execute
--answers evals/fixtures/legacy-workspace.answers.json`, plus the edits listed here. Each edit is
one that `migrate` doesn't make, with the reason. A file an edit adds is absent from the migrated
fixture, and a file an edit deletes is present in it. `tests/eval-workspace.test.ts` compares the two workspaces and allows exactly these
differences.

| File | Edit | Reason | Commit |
| --- | --- | --- | --- |
| `source/initiatives/test-initiative/decisions/DEC-VT-0008-build-a-second-depot-at-westbrook.md` | In `summary`, replaced "The decision is blocked: the city council hasn't approved buying the land." with "Construction waits on the city council's approval of the land purchase." | The status moved from `blocked` to `accepted` (user's answer 2026-11-04), and the summary still called the decision blocked. A migration doesn't rewrite prose. | `99bbe97` |
| `source/initiatives/test-initiative/decisions/DEC-VT-0009-return-to-service-checks-what-runs-when-and-who-is-answerable.md` | Added the document | The self-consistency eval moved its planted defects and held tensions into the test initiative. | `7eb2d29` |
| `source/initiatives/test-initiative/questions/Q-VT-0004-should-return-to-service-checks-move-into-the-work-order.md` | Added the document | The self-consistency eval moved its planted defects and held tensions into the test initiative. | `7eb2d29` |
| `source/initiatives/test-initiative/evidence/EVID-VT-0007-return-to-service-check-coverage-a-census-of-300-network-assets.md` | Added the document | The self-consistency eval moved its planted defects and held tensions into the test initiative. | `7eb2d29` |
| `.mcp.json` | Deleted the file | The plugin starts its own `wikiphant-keeper` server, and npx finds the engine the repository root depends on. A second, local server gave the agent two sets of the same tools. | `fa52893` |
| `source/initiatives/test-initiative/context/charter.md` | Replaced "records those decisions as ADRs, the open questions as RFCs, and the measurements behind them as evidence" with "records those decisions, the open questions, and the measurements behind them as documents" | `migrate` renames types and IDs, and leaves prose alone. The sentence named the types by their earlier labels. | The commit that added the `plain-type-names` step |
| `wikiphant.config.json` | In the `question` type's template, moved Goals, Non-Goals, Proposal, Tradeoffs, Rollout Plan, and Risks from `required` to `optional` | The preset requires three sections in an open question. `migrate` keeps the nine sections that the earlier engine required, because a workspace owns its template. | The commit that loosened the preset's question template |
