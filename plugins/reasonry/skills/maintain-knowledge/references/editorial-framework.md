# Editorial framework

The editorial rules for every wiki page: what the wiki is for, which sources count, when a page
deserves to exist, how a page is built, and how it cites. Mode files point here rather than repeat
it.

## Purpose

The wiki is a synthesis layer over `source/` for two readers: agents choosing which documents to
read, enforcing constraints, and following procedures; and people who need the rules without
reading fifty decisions. It is **not** a summary of decisions. A page earns its place with knowledge
that comes from combining decisions: implications no single decision states, concrete guidance, and
actionable constraints.

The wiki reads `source/` and never changes it.

## Source Authority Tiers

Not all sources carry equal weight. Apply this hierarchy when planning pages and writing content.

| Tier | Source Type | Role | Behavioral Rule |
| ---- | ----------- | ---- | --------------- |
| 1 | Decisions in a `live` status after their first, such as `accepted` | Canonical decision backbone | Page thesis must be grounded here |
| 2 | Charter and foundational `context/` documents | Framing authority | May co-anchor a page thesis alongside tier 1 |
| 3 | Evidence documents in a `live` status | Validation authority | Supports and validates claims; does not originate them |
| 4 | `plan/` documents: roadmap, workstreams, dependencies | Operational context | Provides timeline and sequencing; does not define rules |
| 5 | Open questions in the `open` status | Proposal-level | May extend, qualify, or forecast; never silently redefine |
| 6 | Decisions in their first status, such as `draft` | Provisional enrichment | Always marked provisional; never forms the core thesis |

**A source in a status that isn't `live` never feeds a page.** `get_config` marks each status. If a
cited source retires, `validate` warns about the page, and refresh re-derives it from the successor.

### Rules

- A page's core thesis must come from tier 1–2 sources.
- Tier 3–4 sources provide supporting evidence and operational context.
- Tier 5–6 sources may extend, complicate, or qualify — but must not silently redefine the page's main message.
- If a page cannot be grounded in at least 2 tier-1/2 sources, it likely does not deserve standalone existence.

## Page Candidacy Test

Every candidate page must pass all four criteria. If it fails any, merge it into another page, narrow it to a subsection, or do not create it.

### 1. Distinct Question

The page answers a clear reader question that no other page already answers.

- Test: state the question in one sentence. If another candidate answers the same question, merge.
- Example question: "How does cached data flow from write to invalidation across tiers?"

### 2. Source Nucleus

The page has a coherent set of strong sources supporting its thesis.

- Minimum: 2 tier-1/2 sources directly supporting the page thesis.
- A page built entirely from tier 5–6 sources should not exist as standalone.

### 3. Low Redundancy

The page's scope is not mostly duplicated by another page.

- Test: if >50% of the source set overlaps with another candidate's source set, merge or scope-split.
- Also check: do the reader questions overlap substantially?

### 4. Useful Synthesis

The page produces cross-cutting knowledge that no single source contains.

- If the page is just "DEC-X says Y" with no insight from combining sources, absorb it into a broader page.
- The wiki is not a decision summary layer.

## Guide Candidacy Supplement

Guides serve a different purpose from pages of constraints and pages of background. A guide may be justified even when it substantially overlaps with the sources of a page of constraints, as long as it transforms reference knowledge into an execution path.

Create or keep a guide when all of the following are true:

1. **Execution Question**

   - The page answers a "How do I..." question rather than a "What is true..." question.
   - Example: "How do I create a cache override using the approved override mechanisms?"

2. **Source-Grounded Procedure**

   - The ordered steps are traceable to cited sources.
   - The guide does not invent workflow steps that the sources do not support.

3. **Likely Agent Task**

   - The task is likely to be performed by an external agent connected via MCP, or by a developer repeatedly consulting the wiki.
   - Signals: frequent implementation work, high cost of mistakes, multiple decision points, or repeated need to combine several pages of constraints.

4. **Meaningful Transformation**

   - The guide converts constraints, placement rules, APIs, or sequencing into an ordered execution path.
   - A guide is not required if it merely repeats the same bullets as a page of constraints without increasing actionability.

Guide candidates may reuse the same tier-1/2 sources as companion pages of constraints. A distinct execution question is sufficient justification if the above criteria are met.

## Overlap Detection

Before approving any page plan, compare candidates pairwise:

| Signal | Action |
| ------ | ------ |
| Two pages answer substantially the same reader question | Merge into one |
| >50% source set overlap between two candidates | Merge or scope-split with explicit boundary |
| Same background narrative repeated across candidates | Extract shared background into one page of background |
| One page is a subset of another's implementation section | Absorb the smaller into the larger |

**Exception — companion guide:** if a page of constraints and a guide share >50% of their sources but answer different reader questions (`What constrains this?` vs `How do I do this?`), keep both. Declare their relationship explicitly in the plan and cross-link them in the final content.

Prefer fewer, denser, more useful pages over many thin ones.

## Task Utility for MCP Agents

When the wiki is intended for external agents via MCP, evaluate practical usefulness in addition to synthesis quality.

Before finalizing a page plan, identify the top 3–5 likely external-agent tasks for the initiative. Examples: choosing the correct option, creating an override, defining a new component, placing code in the repository, or extracting a shared module.

For each task, decide whether the wiki should provide:

- a **page of constraints** only — enough when the task is mainly about constraints or decision criteria,
- a **guide** only — enough when the task is purely procedural,
- **both** — needed when the agent must understand constraints and then execute a repeatable procedure,
- or **none yet** — acceptable only when source support is too weak or too provisional.

Do not treat task-oriented guides as editorial failures simply because they overlap with reference pages. A practical MCP wiki should minimize re-derivation during task execution.

## Confidence Scoring

Assign confidence to each plan item based on source authority mix:

| Confidence | Criteria |
| ---------- | -------- |
| **high** | Thesis grounded in 2+ accepted decisions; no contradictions; no provisional dependency |
| **medium** | Some synthesis required; or 1 provisional source influences a section; or minor ambiguity |
| **low** | Conflicting sources; heavily provisional; weakly evidenced; or unresolved contradiction |

## Quality Bar

A good wiki page must:

- Answer one clear reader question
- Synthesize knowledge across sources — not summarize individual documents
- Distinguish canonical from provisional knowledge
- Surface contradictions instead of flattening them
- Stay narrow enough to be useful (2–6 related sources; more suggests scope is too broad)
- Cite every factual claim with source IDs
- Include only genuinely relevant related sources
- Justify its existence relative to neighboring pages
- Support likely consumer tasks: when aimed at MCP agents, frequent tasks should have either a dedicated guide or a clearly marked decision procedure in a rule page

## Anti-Patterns

### Critical (must avoid)

- **One-decision summary page** — a page that restates a single decision without cross-cutting synthesis. Absorb into a broader page.
- **Provisional-as-canonical** — treating tier 5–6 sources as settled. Always mark them provisional.
- **Mechanical source mapping** — creating one page per source cluster without testing page value. Apply the candidacy test.

### Warning (watch for)

- **Over-splitting** — too many thin pages that could be one strong page. Merge when reader questions overlap.
- **Background duplication** — the same historical narrative repeated across pages. Extract to one page of background and cross-link. Specifically: tables (ownership, criteria, stakeholder tensions) must live in exactly one page. Other pages reference them via cross-link, not by inlining a copy.
- **Citation-only update** — adding a source to `sources` without changing content. If the source matters, the content should change.
- **Scope creep** — a page that tries to cover too many topics. If >6 sources are needed, the scope is probably too broad.
- **Reference-only wiki** — the page set explains architecture and constraints but leaves common implementation tasks to be reconstructed from multiple pages.
- **Guide starvation** — high-frequency external-agent tasks are covered only by pages of constraints with no execution surface.

### Style (prefer to avoid)

- **Mechanical refresh** — replacing source citations without rethinking the page thesis. Refresh is thesis re-evaluation.
- **Orphan cleanup without knowledge disposition** — deleting a page without a knowledge disposition in the removal plan and its result.
- **Flat contradiction handling** — noting a contradiction in a callout without letting it influence page structure.

## Page type, place, and structure

A page is an Open Knowledge Format concept. OKF has no list of page types, no folder for a type,
and no intent: `type` names the kind of knowledge the page holds, and folders group pages by topic.

**Type.** Choose the word a reader would file the page under, in title case, such as `Standard`,
`Policy`, `Architecture`, `Playbook`, `Guide`, `Reference`, or `Overview`. A kind from the
initiative's own domain, such as `API Endpoint`, is as good. Before you coin a type, read the
`index.md` of the initiative's folder: it groups the existing pages by type. One kind of knowledge
keeps one name.

**Place.** A page lives in its initiative's folder, `wiki/<initiative>/`, and the folder is the
page's initiative. When three or more pages cover one topic, put them in a subfolder named for the
topic, such as `wiki/<initiative>/caching/`. Never make a folder for a type. Filenames are
kebab-case and descriptive. Each initiative has one entry page, `wiki/<initiative>/overview.md`,
that says where the initiative stands and where to start.

**`index.md`.** The engine writes an `index.md` in every folder on `rebuild_graph`. Never edit one,
and never name a page `index.md` or `log.md`: OKF reserves both names.

**Structure.** The body follows what the reader does with the page.

A page of constraints, such as a standard or a policy: constraints first, then implementation.

```markdown
# <Title>

<One sentence on what these rules constrain.>

## Constraints
- <Constraint> (<source-id>)

## Implementation
### <Aspect>
<Concrete example: paths, patterns, imports>

## Rationale
<Why the constraints exist.>

## Related Sources
```

A page for a task, such as a guide or a playbook: prerequisites, then numbered steps.

```markdown
# <Title>

## Prerequisites
- [ ] <Prerequisite> (<source-id>)

## Steps
### 1. <First step>

## Related Sources
```

A page of background, such as an architecture or an overview: explanatory prose, then Related Sources.

## Citations and markers

- **Every factual claim cites its source inline:** `<claim> (<source-id>)`, or several IDs for a
  claim combined from several sources. No uncited claims.
- **Synthesis** that no single source states is marked:

  ```markdown
  > 🔗 **Synthesis:** Combining <point from ID-1> with <point from ID-2> implies <conclusion>.
  ```

- **Provisional** content from a tier 5–6 source is marked:

  ```markdown
  > 📋 **Provisional (pending <source-id>):** <claim that may change once it settles>
  ```

- **Contradictions** between sources are stated, not flattened:

  ```markdown
  > ⚠️ **Contradiction:** <ID-1> states <A>, but <ID-2> states <B>. This needs a decision.
  ```

- **Source documents** are named by bare ID, never by a file link: the ID survives any change to
  the document's file. Other wiki pages are linked with relative Markdown links.

## Related Sources

Every page ends with a `## Related Sources` table of 2–6 IDs. The right column describes what the
source covers, not what the reader should do with it. More than 6 suggests the page is too broad.

```markdown
## Related Sources

| Source | Relevance |
| --- | --- |
| <source-id> | <what this source covers> |
```
