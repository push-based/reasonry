# Editorial Framework

Shared editorial judgment criteria for all wiki modes. Mode files reference this document — do not duplicate its content inline.

## Source Authority Tiers

Not all sources carry equal weight. Apply this hierarchy when planning pages and writing content.

| Tier | Source Type | Role | Behavioral Rule |
| ---- | ----------- | ---- | --------------- |
| 1 | Accepted ADRs | Canonical decision backbone | Page thesis must be grounded here |
| 2 | Charter, constraints, foundational context | Framing authority | May co-anchor a page thesis alongside tier 1 |
| 3 | Evidence docs (EVID) | Validation authority | Supports and validates claims; does not originate them |
| 4 | Roadmap, workstreams, dependencies | Operational context | Provides timeline and sequencing; does not define rules |
| 5 | RFCs (open, resolved) | Proposal-level | May extend, qualify, or forecast; never silently redefine |
| 6 | Pending, blocked, draft ADRs | Provisional enrichment | Always marked provisional; never forms the core thesis |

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

- If the page is just "ADR-X says Y" with no insight from combining sources, absorb it into a broader page.
- The wiki is not an ADR summary layer.

## Guide Candidacy Supplement

Guides serve a different purpose from rule and context pages. A guide may be justified even when it substantially overlaps with a rule page's sources, as long as it transforms reference knowledge into an execution path.

Create or keep a guide when all of the following are true:

1. **Execution Question**

   - The page answers a "How do I..." question rather than a "What is true..." question.
   - Example: "How do I create a cache override using the approved override mechanisms?"

2. **Source-Grounded Procedure**

   - The ordered steps are traceable to cited sources.
   - The guide does not invent workflow steps that the sources do not support.

3. **Likely Agent Task**

   - The task is likely to be performed by an external agent connected via MCP, or by a developer repeatedly consulting the wiki.
   - Signals: frequent implementation work, high cost of mistakes, multiple decision points, or repeated need to combine several rule pages.

4. **Meaningful Transformation**

   - The guide converts constraints, placement rules, APIs, or sequencing into an ordered execution path.
   - A guide is not required if it merely repeats the same bullets as a rule page without increasing actionability.

Guide candidates may reuse the same tier-1/2 sources as companion rule pages. Distinct execution intent is sufficient justification if the above criteria are met.

## Overlap Detection

Before approving any page plan, compare candidates pairwise:

| Signal | Action |
| ------ | ------ |
| Two pages answer substantially the same reader question | Merge into one |
| >50% source set overlap between two candidates | Merge or scope-split with explicit boundary |
| Same background narrative repeated across candidates | Extract shared background into one context page |
| One page is a subset of another's implementation section | Absorb the smaller into the larger |

**Exception — companion guide:** if a rule page and a guide page share >50% of their sources but answer different reader questions (`What constrains this?` vs `How do I do this?`), keep both. Declare their relationship explicitly in the plan and cross-link them in the final content.

Prefer fewer, denser, more useful pages over many thin ones.

## Task Utility for MCP Agents

When the wiki is intended for external agents via MCP, evaluate practical usefulness in addition to synthesis quality.

Before finalizing a page plan, identify the top 3–5 likely external-agent tasks for the initiative. Examples: choosing the correct option, creating an override, defining a new component, placing code in the repository, or extracting a shared module.

For each task, decide whether the wiki should provide:

- a **rule page** only — enough when the task is mainly about constraints or decision criteria,
- a **guide page** only — enough when the task is purely procedural,
- **both** — needed when the agent must understand constraints and then execute a repeatable procedure,
- or **none yet** — acceptable only when source support is too weak or too provisional.

Do not treat task-oriented guides as editorial failures simply because they overlap with reference pages. A practical MCP wiki should minimize re-derivation during task execution.

## Confidence Scoring

Assign confidence to each plan item based on source authority mix:

| Confidence | Criteria |
| ---------- | -------- |
| **high** | Thesis grounded in 2+ accepted ADRs; no contradictions; no provisional dependency |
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

- **One-ADR summary page** — a page that restates a single ADR without cross-cutting synthesis. Absorb into a broader page.
- **Provisional-as-canonical** — treating proposed/blocked/draft sources as settled truth. Always mark provisional.
- **Mechanical source mapping** — creating one page per source cluster without testing page value. Apply the candidacy test.

### Warning (watch for)

- **Over-splitting** — too many thin pages that could be one strong page. Merge when reader questions overlap.
- **Background duplication** — the same historical narrative repeated across rule and context pages. Extract to one context page and cross-link. Specifically: tables (ownership, criteria, stakeholder tensions) must live in exactly one page. Other pages reference them via cross-link, not by inlining a copy.
- **Citation-only update** — adding a source to frontmatter without changing content. If the source matters, the content should change.
- **Scope creep** — a page that tries to cover too many topics. If >6 sources are needed, the scope is probably too broad.
- **Reference-only wiki** — the page set explains architecture and constraints but leaves common implementation tasks to be reconstructed from multiple pages.
- **Guide starvation** — high-frequency external-agent tasks are covered only by rule pages with no execution surface.

### Style (prefer to avoid)

- **Mechanical refresh** — replacing source citations without rethinking the page thesis. Refresh is thesis re-evaluation.
- **Orphan cleanup without knowledge disposition** — deleting a page without recording where the knowledge went.
- **Flat contradiction handling** — noting a contradiction in a callout without letting it influence page structure.
