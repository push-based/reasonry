# Surface: `output/`

Authored agent artifacts (`output/ai/`) and deliverable documents (`output/documents/`). Assumes
SKILL.md Step 1 has run.

**This is the surface that acts.** A stale source document waits to be read; a stale wiki page waits
to be read; a stale rule in `output/ai/` applies itself on every interaction with the agent it
configures. Findings here start one tier above their equivalent elsewhere.

## Why this surface needs its own sweep

Artifact drift used to be detected only as a side effect of the wiki sweep, through a wiki page's
`agent_refs` back-link. That link is **one-directional and optional** — the wiki points at the
artifact, and nothing requires an artifact to be pointed at. An artifact no page names is invisible to
that path entirely, which check 4 below is what finds.

## 1. Referential integrity

Deterministic, so run the script rather than reading for it. It takes any path, so it sweeps a tree:

```bash
node <the author-agent-artifact skill's directory>/scripts/verify-artifact.mjs output --quiet
```

| Exit | Meaning |
| ---- | ------- |
| 0 | Every reference resolved |
| 1 | At least one broken reference — **blocker** |
| 2 | Usage error (bad path, or no markdown found) |

**Paste the real output.** Exit 2 with "no markdown found" means the sweep did not run — report it as
➖ not checked, never ✅.

It checks markdown links and backticked relative paths, and deliberately ignores fenced code blocks,
external URLs, bare anchors, absolute paths and placeholders. That exclusion trades a few missed prose
references for near-zero false positives.

## 2. Source-annotation drift

The check nothing else performs. An artifact rule carries `_Source: <ID> §<section>_`; that ID has a
current status, and the rule does not know it.

1. Collect every `_Source:` annotation under `output/ai/`.
2. Resolve each ID with `read_document`.
3. Compare.

| Cited source status | Tier | Why |
| --- | --- | --- |
| `superseded` / `rejected` | **blocker** | The artifact is enforcing a decision the corpus has reversed |
| `archived` | **blocker** | Enforcing a rule nobody governs |
| ID does not resolve | **blocker** | The rule cites nothing |
| `accepted`, but its `date` is later than the artifact's last edit | should fix | The decision moved under the rule; re-read it |
| `draft` / `proposed` | should fix | An unratified decision is being enforced as if settled |
| `accepted` and current | ✅ | |

Report the **rule id or artifact path**, the cited ID, and its actual status. "Artifact X is stale" is
not actionable; "R-04 in `output/ai/<agent>/rules/cache.md` cites ADR-PROJ-0016, superseded by
ADR-PROJ-0057" is.

## 3. Unsourced artifacts

An artifact carrying **no** `_Source:` annotation cannot be drift-checked at all — check 2 has nothing
to resolve, so it will report clean forever.

Report each as **should fix**, with the count. This is not a style finding: an unsourced rule is one
whose provenance was never recorded, and it is indistinguishable from one somebody invented.

## 4. Back-link coverage

For each artifact under `output/ai/`, ask whether any wiki page names it in `agent_refs` — either by
rule id (`R-03`) or by workspace-relative path.

An artifact with no inbound `agent_refs` sits outside the wiki sweep's reach. Report it as **should
fix** and route to `author-agent-artifact`, which asks for the back-link at authoring time.

If **no** page in the workspace declares `agent_refs` at all, report that as a single finding in its
own right: the back-link loop is unwired, so the wiki sweep contributed nothing here.

## 5. Document claim drift

`output/documents/` holds authored deliverables that quote counts, percentages, and document statuses
out of the corpus. Those go stale silently — the frontmatter validators read frontmatter, never body
prose.

For each number, status, or named fact a document asserts, dispatch the `corpus-claim-auditor`
sub-agent with that claim as the subject. It resolves the ground
truth from the owning document and returns every place the claim is asserted, marked agrees / stale /
conflicting, separating assertions inside already-superseded documents from live drift.

It works per claim, not per tree, so it is targeted: run it on the assertions a document leans on, not
on every sentence.

## When the surface is empty

A workspace with no artifacts yet reports **➖ not checked** for checks 1–4 and says so. An empty tree
is not a healthy tree, and a ✅ here would be the exact failure this file exists to prevent.
