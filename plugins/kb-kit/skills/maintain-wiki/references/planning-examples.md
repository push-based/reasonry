# Planning Examples

Concrete examples of weak and strong page plans. Use these as reference when evaluating candidate pages during generate and ingest modes.

> The examples below use `my-initiative` for concreteness; the same evaluation applies to any initiative — substitute its slug and document IDs.

## Weak Plan — Mechanical Source Mapping

This plan maps sources to pages by topic keyword without testing candidacy.

| # | Page Path | Category | Sources |
| - | --------- | -------- | ------- |
| 1 | `wiki/my-initiative/rules/cache-invalidation.md` | rule | ADR-PROJ-0012 |
| 2 | `wiki/my-initiative/rules/cache-strategy.md` | rule | ADR-PROJ-0043 |
| 3 | `wiki/my-initiative/rules/cache-flow.md` | rule | ADR-PROJ-0057 |
| 4 | `wiki/my-initiative/rules/edge-cache-overrides.md` | rule | ADR-PROJ-0028 |
| 5 | `wiki/my-initiative/context/tier-model.md` | context | ADR-PROJ-0001 |
| 6 | `wiki/my-initiative/context/tier-history.md` | context | ADR-PROJ-0001, ADR-OPS-0032 |

### Why this is weak

- **Pages 1–3** all deal with caching. Their source sets are closely related and their scopes overlap heavily. Three thin pages instead of one strong one.
- **Page 4** touches caching via override surfaces (ADR-PROJ-0028) — overlap with pages 1–3 is unaddressed.
- **Pages 5–6** both draw from ADR-PROJ-0001 and cover the tier model. No clear boundary between "what the model is" and "how it evolved."
- No reader questions declared — impossible to tell what each page is for.
- No candidacy evaluation — pages exist because sources exist, not because readers need them.
- Single-source pages (1, 2, 3, 4, 5) cannot produce meaningful synthesis.

---

## Strong Plan — Editorial Candidacy

This plan groups sources by reader question, tests candidacy, and resolves overlap.

| # | Page Path | Category | Reader Question | Canonical Sources | Provisional | Confidence | Overlap Notes |
| - | --------- | -------- | --------------- | ----------------- | ----------- | ---------- | ------------- |
| 1 | `wiki/my-initiative/rules/cache-invalidation.md` | rule | How does cached data flow from write to invalidation across tiers? | ADR-PROJ-0012, ADR-PROJ-0043, ADR-PROJ-0057 | RFC-PROJ-0004 | high | Scoped to cache write/flow/invalidation. Override surfaces handled in page 2. |
| 2 | `wiki/my-initiative/rules/cache-overrides.md` | rule | What override surfaces do services expose for caching, and what constraints apply? | ADR-PROJ-0028, ADR-PROJ-0027, ADR-PROJ-0059 | — | high | Caching referenced for context but cache flow stays in page 1. |
| 3 | `wiki/my-initiative/context/tier-model.md` | context | Why does the tiered caching model exist, what does each tier own, and how did it evolve? | ADR-PROJ-0001, ADR-OPS-0002, ADR-OPS-0005, ADR-OPS-0032 | — | high | Single context page covering model + history + rationale. No separate "history" page needed. |

**Excluded Candidates:**

| Candidate | Reason | Absorbed Into |
| --------- | ------ | ------------- |
| `cache-strategy.md` | Same reader question as cache-invalidation; source overlap >80% | Page 1 |
| `cache-flow.md` | Same reader question as cache-invalidation; ADR-PROJ-0057 is one of three cache sources | Page 1 |
| `tier-history.md` | Reader question overlaps with tier-model; ADR-PROJ-0001 shared | Page 3 |
| `edge-cache-overrides.md` | Renamed and broadened to cache-overrides; added ADR-PROJ-0027 and ADR-PROJ-0059 | Page 2 |

### Why this is strong

- **3 pages instead of 6** — each answers a distinct question, each has 3+ canonical sources, no significant overlap.
- Reader questions are explicit — approval reviewer can judge whether the page set covers the right territory.
- Overlap is resolved before writing — cache scope boundary between pages 1 and 2 is declared upfront.
- Excluded candidates are documented with rationale — the reviewer sees what was merged and why.
- Confidence is grounded in source authority — all three pages are high-confidence because they're built on accepted ADRs.

---

## Strong Plan — Companion Guide Allowed

This plan keeps a rule page and a guide page that intentionally share sources because they answer different questions.

| # | Page Path | Category | Reader Question | Canonical Sources | Provisional | Confidence | Overlap Notes |
| - | --------- | -------- | --------------- | ----------------- | ----------- | ---------- | ------------- |
| 1 | `wiki/my-initiative/rules/cache-overrides.md` | rule | What override surfaces are allowed, and what constraints govern their use? | ADR-PROJ-0027, ADR-PROJ-0028, ADR-PROJ-0059, ADR-PROJ-0060 | RFC-PROJ-0013 | high | Reference surface for constraints, runtime pieces, and public contracts. |
| 2 | `wiki/my-initiative/guides/create-cache-override.md` | guide | How do I create a cache override using the approved override mechanisms? | ADR-PROJ-0027, ADR-PROJ-0028, ADR-PROJ-0059, ADR-PROJ-0060 | RFC-PROJ-0013 | high | Shares sources with page 1 by design. Different question: execution, not constraints. |

**Why this is strong**

- The pages share most of their sources, but they do not compete. Page 1 explains the allowed mechanisms and contracts; page 2 turns those rules into a repeatable procedure.
- An external agent connected via MCP can read page 1 for boundaries and page 2 for ordered execution without reconstructing the workflow from implementation sections.
- The overlap is deliberate and justified by intent (`enforce` vs `execute`).

**When this pattern is appropriate**

- The likely task is high-frequency or high-risk.
- The rule page already contains enough concrete implementation detail to support a procedure.
- The guide materially improves task completion, not just page count.
