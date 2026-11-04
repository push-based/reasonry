# Wiki Schema

This document defines how the wiki is structured, maintained, and quality-checked. It is the canonical reference for the `maintain-wiki` skill and for anyone editing wiki pages directly.

## Purpose

The wiki is an **agentic knowledge layer** — an LLM-maintained synthesis of `source/` documents designed for two audiences:

1. **AI agents** — selecting which source documents to read, enforcing constraints, following implementation patterns
2. **Developers** — understanding architectural rules, implementation patterns, and workflows without reading 50+ ADRs

The wiki is **not** a summary of ADRs. It synthesizes knowledge that emerges from combining decisions — implications no single ADR states, concrete implementation guidance, and actionable constraints.

## Source Filtering Rule

Only source documents with these statuses feed the wiki:

- **`accepted`** — decisions in effect (primary source material)
- **`proposed`** — awaiting review (noted as provisional in wiki pages)
- **`blocked`** — accepted but blocked on dependencies (noted with blocker context)
- **`draft`** — work in progress (noted as draft/provisional)

**Excluded statuses — NEVER cite these in wiki pages:**

- **`archived`** — no longer relevant; historical only
- **`superseded`** — replaced by a newer decision; cite the superseding ADR instead

If a previously-cited source becomes archived or superseded, the wiki page must be refreshed to remove or replace that citation.

## Page Types

Pages are organized by **intent** — what the reader (human or agent) is trying to do — not by ADR domain.

| Category       | Directory                 | Purpose                                              | Agent Intent   | Examples                                           |
| -------------- | ------------------------- | ---------------------------------------------------- | -------------- | -------------------------------------------------- |
| **Rule**       | `wiki/<init>/rules/`      | Hard constraints, gates, and implementation patterns | **Enforce**    | `naming-conventions.md`, `data-retention.md`       |
| **Guide**      | `wiki/<init>/guides/`     | Step-by-step workflows for multi-step tasks          | **Execute**    | `onboarding-flow.md`, `escalation-path.md`         |
| **Context**    | `wiki/<init>/context/`    | Background knowledge: history, team model, rationale | **Understand** | `system-overview.md`, `team-model.md`              |
| **Initiative** | `wiki/<init>/overview.md` | Status dashboard and narrative for an initiative     | **Orient**     | `my-initiative/overview.md`                        |

Rule pages include an "Implementation" section for pattern content that was previously in a separate category.

### How Categories Map to Old Structure

| Old Category        | New Category             | Rationale                                       |
| ------------------- | ------------------------ | ----------------------------------------------- |
| `topic` (technical) | `rule`                   | Implementation-focused topics become rules      |
| `topic` (org/team)  | `context`                | Organizational topics become background context |
| `domain`            | Eliminated — split       | Constraints → `rule`, patterns → `rule`         |
| `analysis`          | `context`                | Tracking pages belong in context                |
| `initiative`        | `initiative` (unchanged) | —                                               |

## Page Frontmatter

```yaml
---
title: "Cache Architecture"
summary: "Cache design, background refresher, scaled server, and fallback patterns."
initiative: my-initiative # Initiative slug this page belongs to
category: rule # rule | guide | context | initiative
intent: enforce # enforce | execute | understand | orient
sources: # Source document IDs that feed this page
  - ADR-PROJ-0006
  - ADR-PROJ-0005
agent_refs: # Agent instruction/rule files this page corresponds to (optional, one-directional)
  - T-02
  - T-03
last_updated: 2026-04-21
last_operation: generate # generate | ingest | refresh | lint
---
```

### Field Rules

- **`title`** — Required. Human-readable page title.
- **`summary`** — Required. 1–2 sentence synopsis of the page content; used for search ranking and agent discovery.
- **`initiative`** — Required. The initiative slug this page belongs to (e.g. `my-initiative`). Enables initiative-scoped search and filtering.
- **`category`** — Required. One of: `rule`, `guide`, `context`, `initiative`.
- **`intent`** — Required. Tells agents what to do with this page's knowledge:
  - `enforce` — these are constraints; validate code/decisions against them
  - `execute` — these are workflows; follow the steps
  - `understand` — this is background; read for context only
  - `orient` — this is a dashboard; start here to get bearings
- **`sources`** — Required. Array of source document IDs (ADR, RFC, EVID, or context/plan IDs). Every page must cite at least one source. Only cite documents with allowed statuses (see Source Filtering Rule above).
- **`agent_refs`** — Optional. Back-link to the authored agent artifact(s) this page feeds. Two accepted forms: a **rule id** (`T-02`, `L-01`, `R-03`) for one rule inside a rules file, or a **workspace-relative artifact path** (`output/ai/my-initiative-agent/skills/foo/SKILL.md`) for artifacts with no per-rule ids — skills, sub-agents, hooks, tool integrations. One-directional: the wiki points at the artifact; the artifact is not modified from here.

  This field is what makes derived artifacts drift-detectable. `wiki-staleness-scanner` follows it to answer *"the source moved — is the rule derived from it now stale?"*, which nothing else can compute. An artifact no page references sits outside that loop: when its source ADR is superseded, nothing connects the two and the artifact keeps enforcing a constraint that no longer holds. `author-agent-artifact` proposes the back-link at authoring time; record it when offered.
- **`last_updated`** — Required. ISO date of last content update.
- **`last_operation`** — Required. Which wiki operation last touched this page.

### Category ↔ Intent Mapping

Each category has a default intent. Use the default unless there's a strong reason not to.

| Category     | Default Intent | Notes |
| ------------ | -------------- | ----- |
| `rule`       | `enforce`      | —     |
| `guide`      | `execute`      | —     |
| `context`    | `understand`   | —     |
| `initiative` | `orient`       | —     |

## Directory Structure

```
wiki/
├── index.md                        # Master catalog of all wiki pages
├── SCHEMA.md                       # This file
├── log.md                          # Append-only operation log
├── README.md                       # Human intro
├── <initiative>/
│   ├── overview.md                 # Initiative dashboard
│   ├── rules/                      # Hard constraints, gates, conventions, and implementation patterns
│   ├── guides/                     # Step-by-step workflows
│   └── context/                    # Background: history, team, rationale
```

## Naming Conventions

- **Filenames:** kebab-case, descriptive: `naming-conventions.md`, `data-retention.md`
- **Initiative folders:** auto-discovered from `source/initiatives/` slug names — e.g. `wiki/my-initiative/`
- **Placement:** initiative overview at `wiki/<initiative>/overview.md`; all other pages in their category folder
- **No nested subdirectories** within category folders — keep flat

## Content Rules

### Page Structure by Category

**Rule pages** — constraints first, then implementation patterns:

```markdown
# <Page Title>

Summary sentence describing what these rules constrain.

## Constraints

- <Constraint statement> (<source-id>)
- <Constraint statement> (<source-id>)

## Implementation

### <Implementation Aspect 1>

[Concrete example with file paths, code patterns, imports]

### <Implementation Aspect 2>

[How the system resolves — concrete, not abstract]

## Rationale

Brief explanation of why these constraints exist.

## Related Sources
```

**Guide pages** — prerequisites, then numbered steps:

```markdown
# <Page Title>

## Prerequisites

- [ ] <Prerequisite 1>
- [ ] <Prerequisite 2>
- [ ] <Prerequisite 3> (<source-id>)

## Steps

### 1. <First Step>

...

### 2. <Second Step>

...

## Related Sources
```

**Context pages** — explanatory prose is acceptable here:

```markdown
# <Page Title>

Narrative explanation of the topic...

## Related Sources
```

### Mandatory Source Citations

Every factual claim must cite its source document ID inline:

```markdown
<Factual claim from source> (<source-id>).
<Another factual claim synthesized from multiple sources> (<source-id>, <source-id>).
```

**Do not** make uncited factual claims. If cross-referencing produces an insight no single ADR states, flag it as synthesis:

```markdown
> 🔗 **Synthesis:** Combining <insight from source-id-1> with <insight from source-id-2>
> implies <novel conclusion not stated in either source alone>.
```

This replaces the old "unsourced observation" pattern. Synthesis is valuable — unsourced claims are not.

### Cross-Links Between Wiki Pages

Use relative Markdown links:

```markdown
See [<Page Title>](../guides/<page-name>.md) for <related topic>.
These constraints are enforced by [<Page Title>](../rules/<page-name>.md).
```

### Links to Source Documents

Reference source documents by bare ID mention — no relative path to the file:

```markdown
For the full decision, see ADR-PROJ-0005.
```

Source documents move between status subfolders (`decisions/<status>/`) as they transition, so a relative path goes stale the moment a doc changes status. The bare ID stays valid across moves; resolve it via search/`read_document` rather than a file link.

### Provisional Content

When citing proposed, blocked, or draft sources, mark the content as provisional:

```markdown
> 📋 **Provisional (pending <source-id>):** <Claim that may change>
> once this ADR is accepted.
```

### Agent-instruction references

When a wiki page covers the same ground as an agent instruction/rule, reference it one-directionally:

```markdown
<Constraint statement> (<source-id>, Rule <agent-ref-id>).
```

This helps agents cross-reference between the wiki (rationale + context) and the agent instruction/rule files (prescriptive behavioral rules). The wiki only references these files; it never modifies them.

### Related Sources Section

Every wiki page must include a `## Related Sources` section. This section lists source document IDs relevant to the page topic, so readers (human or agent) can trace claims back to source material.

Format:

```markdown
## Related Sources

| Source      | Relevance                                      |
| ----------- | ---------------------------------------------- |
| <source-id> | <Brief description of what this source covers> |
| <source-id> | <Brief description of what this source covers> |
```

Rules:

- **Descriptive, not directive.** Right column describes what the source covers, not what the reader should do with it.
- **Specific IDs only.** List 2–6 document IDs. If more are relevant, the page scope may be too broad.
- **Update on ingest/refresh.** New relevant sources get added; archived/superseded sources get removed.

### Contradictions

When sources contradict each other, flag explicitly:

```markdown
> ⚠️ **Contradiction:** <source-id-1> states <claim A>,
> but <source-id-2> states <conflicting claim B>. This needs clarification.
```

## Index Maintenance (`index.md`)

`wiki/index.md` is the master catalog. Every wiki page must have an entry. Format:

```markdown
## Rules

| Page                                                   | Topic                                | Sources                      |
| ------------------------------------------------------ | ------------------------------------ | ---------------------------- |
| [Cache Architecture](my-initiative/rules/cache-architecture.md) | Cache design and fail-safe patterns | ADR-PROJ-0006, ADR-PROJ-0005 |
```

Categories in order: Rules, Guides, Context, Initiatives.

**Topic column must be scope-descriptive** — state what the page covers, not what it concludes. Write "Cache invalidation strategy and constraints" not "TTL fixed at 60s, manual purge required". Agents must read the actual page (and its cited sources) to learn specific decisions.

**Update index.md** whenever a page is created, removed, or has its sources significantly changed.

## Log Maintenance (`log.md`)

`wiki/log.md` is an append-only chronological record of wiki operations. Format:

```markdown
## [2026-04-05] generate | Initial wiki bootstrap

- Created 20 pages across 5 categories
- Source material: 35 accepted ADRs, 8 RFCs, 5 EVIDs, context/plan docs
- Validation: check-xrefs clean, frontmatter valid
```

Each entry starts with `## [YYYY-MM-DD] <operation> | <summary>` followed by bullet points describing what was done.

## Removal Protocol

When removing a wiki page:

1. Find all references to the page across `wiki/` (other pages + index.md)
2. For each reference: replace with alternative link, or remove the reference
3. Delete the page file
4. Remove the entry from `index.md`
5. Log the removal in `log.md`
6. Validate with the MCP `validate` tool (`target: "xrefs"`) — no dangling references

## Relationship to Other Workspace Layers

| Layer     | Role                                                   | Who maintains                   |
| --------- | ------------------------------------------------------ | ------------------------------- |
| `source/` | Source of truth — structured decisions, context, plans | Humans (via skills)             |
| `wiki/`   | Agentic knowledge layer — synthesized from source/     | LLM (via `maintain-wiki` skill) |
| `docs/`   | User-facing documentation — how to use the workspace   | Humans                          |

- Wiki pages **read from** source/ but never modify it
- Wiki pages may **reference** agent instruction/rule IDs but never modify those files
