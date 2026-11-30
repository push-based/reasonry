# Planning Examples

Concrete examples of weak and strong page plans. Use these as reference when evaluating candidate pages during generate and refresh.

> The examples below use `my-initiative` for concreteness; the same evaluation applies to any initiative — substitute its slug and document IDs.

## Weak Plan — Mechanical Source Mapping

This plan maps sources to pages by topic keyword without testing candidacy.

| # | Page Path | Type | Sources |
| - | --------- | -------- | ------- |
| 1 | `wiki/my-initiative/caching/cache-invalidation.md` | Standard | DEC-PROJ-0012 |
| 2 | `wiki/my-initiative/caching/cache-strategy.md` | Standard | DEC-PROJ-0043 |
| 3 | `wiki/my-initiative/caching/cache-flow.md` | Standard | DEC-PROJ-0057 |
| 4 | `wiki/my-initiative/caching/edge-cache-overrides.md` | Standard | DEC-PROJ-0028 |
| 5 | `wiki/my-initiative/caching/tier-model.md` | Architecture | DEC-PROJ-0001 |
| 6 | `wiki/my-initiative/caching/tier-history.md` | Architecture | DEC-PROJ-0001, DEC-OPS-0032 |

### Why this is weak

- **Pages 1–3** all deal with caching. Their source sets are closely related and their scopes overlap heavily. Three thin pages instead of one strong one.
- **Page 4** touches caching via override surfaces (DEC-PROJ-0028) — overlap with pages 1–3 is unaddressed.
- **Pages 5–6** both draw from DEC-PROJ-0001 and cover the tier model. No clear boundary between "what the model is" and "how it evolved."
- No reader questions declared — impossible to tell what each page is for.
- No candidacy evaluation — pages exist because sources exist, not because readers need them.
- Single-source pages (1, 2, 3, 4, 5) cannot produce meaningful synthesis.

---

## Strong Plan — Editorial Candidacy

This plan groups sources by reader question, tests candidacy, and resolves overlap.

| # | Page Path | Type | Reader Question | Canonical Sources | Provisional | Confidence | Overlap Notes |
| - | --------- | -------- | --------------- | ----------------- | ----------- | ---------- | ------------- |
| 1 | `wiki/my-initiative/caching/cache-invalidation.md` | Standard | How does cached data flow from write to invalidation across tiers? | DEC-PROJ-0012, DEC-PROJ-0043, DEC-PROJ-0057 | Q-PROJ-0004 | high | Scoped to cache write/flow/invalidation. Override surfaces handled in page 2. |
| 2 | `wiki/my-initiative/caching/cache-overrides.md` | Standard | What override surfaces do services expose for caching, and what constraints apply? | DEC-PROJ-0028, DEC-PROJ-0027, DEC-PROJ-0059 | — | high | Caching referenced for context but cache flow stays in page 1. |
| 3 | `wiki/my-initiative/caching/tier-model.md` | Architecture | Why does the tiered caching model exist, what does each tier own, and how did it evolve? | DEC-PROJ-0001, DEC-OPS-0002, DEC-OPS-0005, DEC-OPS-0032 | — | high | Single page of background covering model + history + rationale. No separate "history" page needed. |

**Excluded Candidates:**

| Candidate | Reason | Absorbed Into |
| --------- | ------ | ------------- |
| `cache-strategy.md` | Same reader question as cache-invalidation; source overlap >80% | Page 1 |
| `cache-flow.md` | Same reader question as cache-invalidation; DEC-PROJ-0057 is one of three cache sources | Page 1 |
| `tier-history.md` | Reader question overlaps with tier-model; DEC-PROJ-0001 shared | Page 3 |
| `edge-cache-overrides.md` | Renamed and broadened to cache-overrides; added DEC-PROJ-0027 and DEC-PROJ-0059 | Page 2 |

### Why this is strong

- **3 pages instead of 6** — each answers a distinct question, each has 3+ canonical sources, no significant overlap.
- Reader questions are explicit — approval reviewer can judge whether the page set covers the right territory.
- Overlap is resolved before writing — cache scope boundary between pages 1 and 2 is declared upfront.
- Excluded candidates are documented with rationale — the reviewer sees what was merged and why.
- Confidence is grounded in source authority — all three pages are high-confidence because they're built on accepted decisions.

---

## Strong Plan — Companion Guide Allowed

This plan keeps a page of constraints and a guide that intentionally share sources because they answer different questions.

| # | Page Path | Type | Reader Question | Canonical Sources | Provisional | Confidence | Overlap Notes |
| - | --------- | -------- | --------------- | ----------------- | ----------- | ---------- | ------------- |
| 1 | `wiki/my-initiative/caching/cache-overrides.md` | Standard | What override surfaces are allowed, and what constraints govern their use? | DEC-PROJ-0027, DEC-PROJ-0028, DEC-PROJ-0059, DEC-PROJ-0060 | Q-PROJ-0013 | high | Reference surface for constraints, runtime pieces, and public contracts. |
| 2 | `wiki/my-initiative/caching/create-cache-override.md` | Guide | How do I create a cache override using the approved override mechanisms? | DEC-PROJ-0027, DEC-PROJ-0028, DEC-PROJ-0059, DEC-PROJ-0060 | Q-PROJ-0013 | high | Shares sources with page 1 by design. Different question: execution, not constraints. |

**Why this is strong**

- The pages share most of their sources, but they do not compete. Page 1 explains the allowed mechanisms and contracts; page 2 turns those rules into a repeatable procedure.
- An external agent connected via MCP can read page 1 for boundaries and page 2 for ordered execution without reconstructing the workflow from implementation sections.
- The overlap is deliberate and justified by what the reader does with each page: follow the constraints, or carry out the task.

**When this pattern is appropriate**

- The likely task is high-frequency or high-risk.
- The page of constraints already contains enough concrete implementation detail to support a procedure.
- The guide materially improves task completion, not just page count.
