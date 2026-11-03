---
name: author-output-document
description: "Research initiative knowledge and author structured documents in output/documents/. Use when: writing a technical summary, architecture overview, strategy doc, ways-of-working guide, operational framework, narrative synthesis, or any long-form document about an initiative. Includes a mandatory planning and reasoning phase before writing. Sources from wiki (routing layer) and underlying ADRs/RFCs/EVIDs. NOT FOR: creating ADRs, RFCs, or evidence files — use maintain-source for that."
argument-hint: "Document title or topic + initiative slug + audience + purpose"
---

# Author Output Document

Produces long-form documents in `output/documents/` by first planning, then deep-sourcing from the wiki and the underlying source documents, then writing a synthesis. Initiative-scoped docs go under `output/documents/<initiative>/`; cross-initiative docs (spanning initiatives) stay at the root.

## When to Use

- Writing any document about an initiative (architecture, strategy, ways of working, technical guide, landscape analysis)
- Synthesising knowledge across multiple ADRs or domains into a coherent narrative
- Producing deliverables for stakeholders, onboarding, or external consumption

## Step 1 — Clarify the Request

Before any research, establish:

| Question                                                          | Why it matters                                      |
| ----------------------------------------------------------------- | --------------------------------------------------- |
| What is the document about?                                       | Scopes the source search                            |
| Who is the audience? (engineers, leadership, designers, external) | Determines depth, tone, diagram density             |
| Which initiative? (a single initiative, or cross-initiative)      | Determines which source trees to search             |
| What should a reader _know or be able to do_ after reading?       | Drives structure decisions                          |
| Are there existing documents to extend or supersede?              | Avoids duplication; use `output/documents/` listing |

If the user's request answers these adequately, proceed. Otherwise ask. **Do not start researching until scope is clear.**

## Step 2 — Plan Before Writing

Produce an explicit plan before opening any source file. Write it out — do not skip this in your head.

**Planning output must include:**

1. **Working title** — the filename slug (`kebab-case`)
2. **Document purpose** — one sentence: "This document explains X to Y so they can Z"
3. **Proposed structure** — H2 sections with a one-line description of each
4. **Claims to support** — list the key factual claims the document will make; these drive what must be sourced
5. **Source hypothesis** — which wiki pages and ADR domains are likely relevant (before reading anything)

**Example plan output:**

```
Working title: my-initiative-governance-model
Purpose: Explains the my-initiative ownership model to contributing teams so they know who owns each area and how changes are proposed.
Structure:
  - Background: why the previous centralized model failed
  - The ownership model: who owns which area
  - Decision rights: who can change what
  - How contributing teams propose changes
  - Escalation and veto paths
Claims to support:
  - Team Beta owns the shared core — need ADR
  - Contributing teams have autonomy within defined surfaces — need ADR
  - Old centralized model caused measurable delays — need EVID
Source hypothesis: wiki/my-initiative/context/governance-model.md → ADR-PROJ-0005, 0007, 0008, 0009, 0010, 0011
```

## Step 3 — Source Research

Research in two passes. Do not write prose yet.

### Pass 1: Wiki Index and Topic/Domain Pages

1. Read `wiki/index.md` — find every page whose sources or summary are relevant to your claims
2. Read those wiki pages fully — they are pre-synthesised summaries with source citations
3. Note: each wiki page lists `sources` in frontmatter and inline `[(ADR-PROJ-NNN)]` citations

Wiki pages to prefer:

- **Rules** (`wiki/<init>/rules/`) → hard constraints, implementation patterns
- **Guides** (`wiki/<init>/guides/`) → step-by-step workflows
- **Context** (`wiki/<init>/context/`) → background knowledge, team model, rationale
- **Overview** (`wiki/<init>/overview.md`) → initiative-level context, roadmap, stakeholders

### Pass 2: Underlying Sources

The wiki routes you to source. For every claim in your plan that needs precision:

1. Identify the source IDs from wiki citations — ADRs, EVIDs, or both, depending on how the
   initiative records its knowledge
2. Call `read_document` with the ID to get its full content, including `doc_type` and `status`
3. In an ADR, read **Context**, **Decision**, and **Consequences**. In an EVID, read **Result**,
   **Interpretation**, and especially **`### Does Not Validate`** — never state a claim broader than
   the evidence supports
4. If an ADR names an RFC in its top-level `resolves`, read the RFC if the _why_ matters for your
   document — but cite the resolving ADR, not the RFC (see grounding rule below)

**Which documents may be cited:** accepted ADRs, EVIDs of any status, and `context`/repo docs for
terminology; never a non-accepted ADR, a `plan`, or a `report`. An RFC may be cited only for the fact
that an open question exists, never for its content.

**That RFC carve-out is yours alone.** `author-agent-artifact` bans RFC citations outright, and the
difference is deliberate: an artifact enforces on every interaction with no reader present to weigh a
hedge, while a document is read by someone who can. Do not reconcile the two rules, and do not read
the stricter one as a correction of this one.

**Do not rely solely on the wiki.** The wiki is a synthesis layer — for precise claims, the source
document is ground truth.

### Research Notes

As you read, maintain a compact research note:

```
CLAIM: Team Beta is the current build team for the shared core
SOURCE: ADR-PROJ-0036 (accepted) — "Team Beta builds the shared core during the initial rollout phase"
WIKI: my-initiative/context/team-model.md confirms, adds detail on long-term handoff

CLAIM: Config override is the lowest-cost customization
SOURCE: ADR-PROJ-0027 — five-level gradient, config override at level 1
WIKI: my-initiative/rules/customization-model.md has the full gradient table
```

## Step 4 — Reason Before Writing

After research, reason through the document before drafting:

- Does the evidence support each claim? Flag any claim with no source as an assumption — mark it explicitly in the document or drop it.
- Are there tensions or contradictions between ADRs? Note them — good documents acknowledge complexity. To make this rigorous, dispatch the `corpus-contradiction-auditor` sub-agent with `mode: topic; topic: "<the doc's core topic>"; initiative: "<slug>"` — it surfaces accepted↔accepted contradictions to acknowledge rather than paper over.
- Is the proposed structure still right? Revise if research changed what's important.
- What is _not_ covered by the initiative's decisions? Scope edges belong in the document.

## Step 5 — Write the Document

### File Location

```
output/documents/<initiative>/<kebab-case-title>.md   # initiative-scoped doc
output/documents/<kebab-case-title>.md                # cross-initiative doc (spans initiatives)
```

### Document Header Convention

Follow the pattern of existing documents (no YAML frontmatter):

```markdown
# <Title>

**Owner:** <team or person>
**Status:** Draft
**Last updated:** YYYY-MM-DD

---
```

### Writing Guidelines

**Structure for technical/architecture documents:**

- Lead with _what problem this solves_ and _who it's for_
- Use H2 for major sections, H3 for sub-sections
- Tables for comparisons, decision matrices, role maps
- Mermaid diagrams for architecture flows (use the style from existing docs)
- End with constraints, open questions, or next steps if relevant

**Style rules:**

- State decisions as facts: "the shared core is built by Team Beta during the rollout phase" not "it was decided that..."
- Cite sources inline when making non-obvious claims: `(ADR-PROJ-0036)`
- Keep sentences short. Avoid hedging language unless genuine uncertainty exists.
- No filler sections. Every H2 must earn its place.

**Audience calibration:**
| Audience | Adjust |
|---|---|
| Engineers | Include code patterns, API names, file paths |
| Leadership | Lead with outcomes, reduce implementation detail |
| Designers | Focus on system model and hand-off points |
| Mixed/external | Define terms on first use; avoid internal acronyms |

### Checking Existing Documents

Before creating, check `output/documents/` (and the initiative's `output/documents/<initiative>/` subdir) for existing files on the topic:

- If one exists: **extend or supersede it**, don't create a parallel document
- If superseding: add a deprecation header to the old file

## Step 6 — Validate Before Delivering

> **Sub-agent dispatch (freshness gate):** before finalizing, dispatch the `corpus-claim-auditor` sub-agent once per headline figure or status the draft asserts — `claim_class: count|percentage|status; subject: "<the claim>"; initiative: "<slug>"`. It returns the ground truth plus every assertion with a verdict, flagging any value that is stale or conflicting in a live or output doc (e.g. shipping "41 candidates" when the live count is 38). Resolve flagged values before delivering. It detects only — you make the edit.

Before presenting the document:

- [ ] Every major claim is traceable to a specific section of an **admissible** source
- [ ] No claim states more than its source establishes — EVID-grounded claims checked against `### Does Not Validate`
- [ ] Claims without sources are explicitly marked as assumptions or open questions
- [ ] No contradictions with active ADRs (check status — don't cite superseded or archived ones). Where an EVID and an accepted ADR conflict, the ADR wins
- [ ] Document answers the "what should reader know/do" question from Step 1
- [ ] File saved to the correct location (`output/documents/<initiative>/` for initiative-scoped, root for cross-initiative) with correct naming

## MCP Tools for Research

Use these during Step 3 to accelerate sourcing.

### `search` — Primary discovery tool

Use this as the **first step** in any research workflow. Finds documents by concept, catching semantic matches that tag-based queries miss.

- `search` with `query: "ownership model"` — find docs about who owns which area
- `search` with `query: "cache invalidation strategy"` — find docs about caching decisions
- `search` with `query: "<topic>", initiative: "my-initiative"` — scope to one initiative

### `list_documents` — Exhaustive structural query

Use this for exhaustive coverage after `search` narrows the topic, or when you need all docs matching a structural filter.

- `list_documents` with `tags: ["topic/performance", "kind/decision"]` — all performance-related decisions (tag vocab is per-initiative)
- `list_documents` with `tags: ["topic/security"], status: "accepted"` — all accepted security decisions
- `list_documents` with `doc_type: "adr", group_by: "status"` — see what statuses are populated

### `read_document` — Resolve an ID to its full content

Use this when `search` or wiki citations give you an ADR ID and you need the actual document.

- `read_document` with `id: "ADR-PROJ-0043"` — full frontmatter + body
- `read_document` with `id: "RFC-PROJ-0004"` — works for any document type

### `find_references` — See what references a document

Use this when you want to understand the downstream impact of a decision — which other ADRs, plans, or proposals cite it.

- `find_references` with `id: "ADR-PROJ-0027"` — all incoming references
- `find_references` with `id: "ADR-PROJ-0031"` — who cites this decision

## Reference Paths

| Resource             | Path                                         |
| -------------------- | -------------------------------------------- |
| Wiki index           | `wiki/index.md`                              |
| Wiki rules           | `wiki/<init>/rules/`                         |
| Wiki guides          | `wiki/<init>/guides/`                        |
| Wiki context         | `wiki/<init>/context/`                       |
| Initiative ADRs      | `source/initiatives/<init>/decisions/`       |
| Initiative proposals | `source/initiatives/<init>/proposals/`       |
| Evidence             | `source/initiatives/<init>/evidence/`        |
| Existing output docs | `output/documents/`                          |
