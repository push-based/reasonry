# Knowledge Sourcing Protocol

How to gather the initiative's knowledge before authoring any agent artifact. The wiki is the routing
and synthesis layer; the underlying **source documents** are authoritative. Both must be consulted.

> **Which documents may be cited:** accepted ADRs, EVIDs of any status, and `context`/repo docs
> for terminology only. Never an RFC — in any form, including the bare fact that it exists — nor a
> non-accepted ADR, a `plan`, or a `report`. SKILL.md § Phase 2 carries why the RFC ban is absolute
> here and narrower in `author-output-document`.
>
> Initiatives differ in how they record knowledge. A decision-heavy initiative grounds mostly on
> ADRs; a practitioner initiative may hold few or no ADRs and record its craft as EVIDs by charter
> design. Both are sourceable — the citation and its status qualifier carry the difference.

---

## Step 1: Orient via Search and Wiki Index

Call `search` with the topic or capability name to discover relevant documents across the workspace. This catches semantic matches that browsing the wiki index alone might miss.

Then read `wiki/index.md`. This file catalogs every wiki page with a summary and the source IDs it covers.

Identify which topic(s), domain(s), or analysis pages are relevant to the capability you're
authoring. Note the source IDs listed in the "Sources" column — those are the documents you must
read in Step 3. They may be ADRs, EVIDs, or both, depending on how the initiative records knowledge.

---

## Step 2: Read Relevant Wiki Pages

From the wiki index, identify pages relevant to your topic. Read each one. Wiki pages carry:

- `sources` frontmatter field — array of source-document IDs that back this page (ADR, EVID, or both)
- `agent_refs` frontmatter field — references to agent instruction/rule files under `output/ai/`
  that this page relates to (present only on pages linked to authored agent artifacts)
- Inline citations like `(ADR-PROJ-0031)` — pinpointing which ADR supports which claim
- `last_updated` — tells you if the page is reasonably current

Wiki pages are organized under `wiki/<slug>/` in subdirectories by purpose:
`context/`, `guides/`, `rules/`, plus `overview.md` at the initiative root.

---

## Step 3: Read Underlying Sources

From the `sources` frontmatter of each wiki page you read (plus inline citations), collect all
referenced source IDs and read each one.

### Finding Source Files

Call `read_document` with `id: "ADR-PROJ-NNNN"` or `id: "EVID-PROJ-NNNN"` to get the full document
content (frontmatter + body). This is the preferred method — no need to know the file path.

### Check admissibility first

`read_document` returns `doc_type` and `status`. Before extracting anything, check the document
against admissibility:

- **Accepted ADR** — use freely.
- **EVID, any status** — usable; note the status, it goes in the annotation.
- **Non-accepted ADR, any RFC, `plan`, `report`** — **not** a citable source. Do not extract rules
  from it. If a wiki page routed you to one, that page is citing something it should not; note it
  and move on to the admissible sources.
- **Superseded / rejected / archived** — follow `succeeded_by` to the successor and read that
  instead. It records one hop, so keep walking until a successor has none.

### What to Read in Each Source

**In an ADR** — focus on the sections carrying authoritative content:

| Section                    | What it gives you                                     |
| -------------------------- | ----------------------------------------------------- |
| `## Decision`              | The specific rule or architectural choice made        |
| `## Consequences`          | Constraints, implications, follow-on rules            |
| `## Context`               | Background — scope of what the decision actually covers |
| `## Alternatives Considered` | What was rejected — useful for "never do X" rules   |

**In an EVID** — the structure differs, and one section is a hard guard:

| Section                    | What it gives you                                          |
| -------------------------- | ---------------------------------------------------------- |
| `## Result`                | The measurement or observation itself                      |
| `## Interpretation`        | What the evidence is taken to mean                         |
| `### Validates`            | Claims the evidence supports — the groundable material     |
| `### Does Not Validate`    | **Read this before writing any rule.** Claims the evidence explicitly does *not* support |
| `### Tensions Identified`  | Known conflicts — a rule that ignores one is likely wrong  |
| `## How to Reproduce`      | Whether the finding is verifiable at all                   |

> **A rule may never encode something an EVID's `### Does Not Validate` section disclaims.** This is
> the most common way an evidence-grounded rule goes wrong: the evidence supports a narrow claim,
> the rule states a broad one. Encode the narrow claim.

Skip `## Status history` and `## Reviewers` in either type — not relevant for artifact content.

---

## Step 3b: Filter for Agent Actionability

After reading all source sections, filter the extracted facts through this question:

> **Can a coding agent enforce or apply this fact when generating, reviewing, or modifying code?**

Examples of what passes:

| Fact                                                              | Why it passes                          |
| ----------------------------------------------------------------- | -------------------------------------- |
| "A module may not import from packages outside its own domain"    | Agent can validate imports             |
| "Public modules must expose a versioned, stable API"             | Agent can check the API shape          |
| "Place shared primitives in `packages/<area>/`"                   | Agent can enforce file placement       |
| "Cache keys must include a version prefix"                        | Agent can validate the pattern in code |

Examples of what fails:

| Fact                                                   | Why it fails                                   |
| ------------------------------------------------------ | ---------------------------------------------- |
| "Team Alpha owns all shared components"                | Ownership is a human concern, not a code rule  |
| "Promotion requires product-owner sign-off"            | Approval workflow — agent can't perform this   |
| "Breaking changes require a 3–6 month deprecation"     | Timeline policy — agent doesn't schedule       |
| "Minimum 2-business-day SLA for bug reports"           | SLA — irrelevant to code generation            |
| "Subject-matter experts validate new patterns"         | Human process — agent can't validate on behalf |

Discard facts that fail. They may be accurate per the ADR but are not useful as agent knowledge.

**Exception:** Skills and sub-agents may retain human-process facts if the skill's purpose is to
_surface_ that information to a developer (e.g., a "who to ask" lookup skill). Rules files never
retain human-process facts.

---

## Step 4: Record Sources

Before authoring, make a note of:

- All wiki pages read (e.g., `wiki/my-initiative/context/domain-model.md`)
- Every source read, **with its `doc_type` and `status`** — you need these to write the annotation
  qualifier correctly, and re-reading each document to recover them is expensive:

  ```text
  ADR-PROJ-0001  (adr, accepted)
  ADR-PROJ-0004  (adr, accepted)
  EVID-PROJ-0012 (evidence, draft)
  EVID-PROJ-0015 (evidence, documented)
  ```

Use these in:

- Inline `_Source: <ID> §<section>_` annotations — accepted ADRs need no
  qualifier; everything else carries `(<doc_type>, <status>)`
- The confirmation message after artifact creation

---

## Sourcing Sufficiency

Sourcing is sufficient when all four conditions hold:

1. **Traceability** — every rule or guidance point in the draft traces to a specific **section of an
   admissible source** (accepted ADR, EVID of any status, or a `context`/repo doc for terminology)
2. **Annotated trust** — every citation to anything other than an accepted ADR carries its
   `(<doc_type>, <status>)` qualifier, so the approval gate can see what it is approving
3. **No unread dependencies** — no referenced source cites a dependency (in its flat `links` list or
   its top-level `refined_by`) that hasn't been read. `links` is untyped, so what a listed document
   is — evidence, decision, proposal — comes from its own `doc_type`, not from the edge
4. **Wiki consulted** — `wiki/index.md` has been checked for the topic, and at least the
   most relevant wiki page has been read

If these conditions hold with 1 wiki page and 1 source, that's enough. If they require 5 wiki pages
and 8 sources, read all of them.

**If the initiative has no admissible source for a capability**, the artifact does not get authored
from this skill. Say so plainly and name what is missing — the fix is to record the knowledge in the
corpus first (via `maintain-source`), not to lower the bar here.

---

## Using MCP Tools to Accelerate Sourcing

The workspace exposes MCP tools for document discovery and analysis:

- `search` — fuzzy full-text search across all documents. Best for initial topic discovery.
- `read_document` — read any document by ID (ADR, RFC, EVID, wiki page).
- `list_documents` — filter by type, status, tags, initiative. Use for structural queries.
- `find_references` — find all incoming references to a document, or list orphans.
- `query_graph` — traverse the knowledge graph (ancestors, descendants, impact, coverage).

### Check for Orphaned or Unreferenced Docs

Before finalising the source list, confirm no relevant ADR has been overlooked:

Call `find_references` with `orphans: true`.

---

## Important: Wiki Is Not the Full Story

Wiki pages are LLM-generated syntheses. They are accurate but may:

- Omit nuance present in the original source
- Not reflect a very recent status change
- Elide constraints present in an ADR's `## Consequences`, or the limits stated in an EVID's
  `### Does Not Validate`

Always **cross-reference the source text** against the wiki summary before encoding rules into an
artifact. If there's a conflict, the source text wins. The wiki routes; it never grounds.
