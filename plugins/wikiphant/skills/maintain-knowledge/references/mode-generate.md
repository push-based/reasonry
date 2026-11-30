# Mode: generate

Full wiki bootstrap or regeneration from all eligible source materials. Use for initial creation, post-restructuring rebuilds, or periodic full refresh.

Before starting, read [editorial-framework.md](./editorial-framework.md) — it defines source authority, page candidacy, quality bar, and anti-patterns that govern planning and writing.

## Step 1: Scope and discover sources

Scope the run to one initiative, or to each initiative in turn.

Call `list_documents` with the initiative, once per document type and `live` status (`get_config`
lists them). Documents in a status that isn't `live` never feed a page: leave them out and say
so.

**Source triage:** Call `search` with topic keywords to discover relevant sources, then call `read_document` with the ID to read summaries before reading full documents. Select which sources to read in full based on summary relevance.

## Step 2: Analyze the source landscape

Before planning pages, build a conceptual understanding of the source material. This prevents mechanical source-to-page mapping.

### 2a: Build or refresh the knowledge graph

1. Call `query_graph` with `command: "status"` to check freshness.
2. If stale or missing: call `rebuild_graph` (no parameters).

### 2b: Discover natural source groupings and contradictions

Call `query_graph` with `command: "clusters"` — Louvain communities of ≥3 related source docs are natural page candidates (check the `trustworthy` flag; a low-modularity partition is not a reliable grouping).

Call `query_graph` with `command: "contradictions"` — related pairs with conflicting statuses are contradictions to surface.

Additionally, call `search` with key initiative concepts to discover topic clusters that structural graph queries may miss.

### 2c: Synthesize the landscape

Using the cluster and contradiction data plus the discovered sources, identify:

- **Conceptual clusters** — groups of sources that address the same topic area (use `clusters` output as starting point, then refine by reading summaries)
- **Foundational constraints** — hard rules that cut across multiple clusters
- **Recurring workflows** — multi-step processes described across several sources
- **Background topics** — historical, organizational, or rationale material
- **Contradictions** — from `contradictions` output plus any detected by reading sources
- **Provisional areas** — topics that depend on tier 5–6 sources
- **Likely external-agent tasks** — concrete tasks an MCP-connected agent would probably need to perform using this wiki

Apply the source authority tiers from [editorial-framework.md](./editorial-framework.md) to each cluster.

**Output artifact** — present a Source Landscape Summary:

```markdown
### Source Landscape — <initiative>

**Conceptual Clusters:**

| Cluster | Core Sources (tier 1–2) | Supporting Sources (tier 3–4) | Provisional Sources (tier 5–6) | Key Themes |
| ------- | ----------------------- | ----------------------------- | ------------------------------ | ---------- |

**Contradictions Detected:**

- <source-id> vs <source-id>: <brief description>

**Provisional Areas:**

- <topic>: depends on <source-id> (status: <status>)

**Coverage Notes:**

- <gaps, thin areas, or topics with weak source support>

**Likely External-Agent Tasks:**

| Task   | Why It Matters                      | Likely Supporting Sources | Coverage Need                  |
| ------ | ----------------------------------- | ------------------------- | ------------------------------ |
| <task> | <frequency / risk / MCP usefulness> | <source-id>, <source-id>  | constraints / guide / both / none-yet |
```

This artifact is a working document for planning — not a wiki page.

## Step 3: Plan pages and test candidacy

Using the source landscape, plan candidate pages. Do NOT map one page per source cluster by default.

For each candidate page, determine:

- **Page path** and **type** (editorial-framework.md § Page type, place, and structure)
- **Reader question** — one sentence stating what the page answers
- **Canonical sources** — tier 1–2 sources grounding the thesis
- **Provisional sources** — tier 5–6 sources that extend or qualify
- **Confidence** — high / medium / low (per editorial-framework.md § Confidence Scoring)

Also evaluate whether a candidate should have a **companion guide**. A companion guide is justified when:

- the likely agent task is frequent or costly to get wrong,
- the execution path can be grounded in cited sources,
- and the guide answers a distinct `How do I...` question even if it shares most sources with a page of constraints.

**Apply the candidacy test** from [editorial-framework.md](./editorial-framework.md) § Page Candidacy Test to every candidate. Drop or merge candidates that fail.

**Apply the guide candidacy supplement** from [editorial-framework.md](./editorial-framework.md) to any task-oriented guide candidate. Do not suppress a guide solely because its sources overlap heavily with a companion page of constraints.

**Check for overlap** between candidates using [editorial-framework.md](./editorial-framework.md) § Overlap Detection. Resolve overlap before presenting the plan.

**Contradictions** detected in Step 2 should influence page structure:

- A contradiction may justify a dedicated page of background
- A contradiction may require a provisional block in a page of constraints
- A contradiction may force a scope split between canonical practice and emerging proposals

Consult [planning-examples.md](./planning-examples.md) for concrete examples of weak vs. strong plans.

The initiative's entry page is `wiki/<initiative>/overview.md`.

## Step 4: Agree the editorial plan

Present the plan in this format:

```markdown
### Page Plan — <initiative>

| #   | Page Path | Type | Reader Question | Canonical Sources | Provisional Sources | Confidence | Overlap Notes |
| --- | --------- | -------- | --------------- | ----------------- | ------------------- | ---------- | ------------- |

**Excluded Candidates:**

| Candidate | Reason | Absorbed Into |
| --------- | ------ | ------------- |

**Contradictions to Surface:**

| Contradiction | Affected Pages | Handling |
| ------------- | -------------- | -------- |

**External Agent Task Coverage:**

| Task   | Coverage Type                  | Planned Page(s) | Gap / Note   |
| ------ | ------------------------------ | --------------- | ------------ |
| <task> | constraints / guide / both / none-yet | <page path(s)>  | <brief note> |
```

End with total page count, source count, and a brief rationale for the page set as a whole.

If any high-frequency task is left as `none-yet`, explain whether that is due to weak source support or an explicit editorial decision.

Present it as one batch ([conversation.md](../../maintain-source/references/conversation.md)) and
wait for the answer.

## Step 5: Generate the pages

Create in order: pages of constraints, guides, pages of background, then the overview.

Per page:

1. Read every cited source in full.
2. Write the page in its type's structure, with inline citations and the markers from
   editorial-framework.md § Citations and markers.
3. Write the frontmatter: `type`, `title`, `description`, `sources` as `{ id, resource }` with
   `resource` the source file's path from the page's own folder (such as
   `../../source/initiatives/<slug>/decisions/DEC-<PREFIX>-0001.md` for a page in
   `wiki/<slug>/`), and
   `generated: { at: <now, with offset>, by: "process:maintain-knowledge" }`.
4. Reconcile `sources` with the body: every cited ID is in `sources`, and nothing in `sources` is
   unused.
5. Mark content from tier 5–6 sources as provisional.
6. End with `## Related Sources`.
7. Check the page against editorial-framework.md § Quality Bar. For a guide, check that each step
   traces to a cited source.

## Step 6: Audit the pages

After all pages are written, review the set:

- **Coverage verification** — call `query_graph` with `command: "coverage"` to confirm no tier-1 decision was missed.
- **Overlap check** — do any two pages answer substantially the same question? If so, merge before finalizing.
- **Quality bar** — does each page synthesize across sources, or did any degrade into single-decision summaries? Rewrite if needed.
- **Thin page check** — any page with <3 substantive paragraphs likely failed the candidacy test. Consider merging.
- **Contradiction coverage** — were all contradictions from Step 2 surfaced in the appropriate pages?
- **Source/frontmatter reconciliation** — does each page's `sources` array exactly match the source IDs materially used in the body and related sources section?
- **Task coverage** — can an external MCP agent complete the high-frequency tasks from Step 2 without reconstructing procedures from several pages of constraints? If not, add or strengthen guides before finalizing.

## Step 7: Finish

Run `rebuild_graph`, which also writes the folders' `index.md` files, then `validate`. Fix every
error and every wiki warning for the pages you wrote, as "Finish with" in [SKILL.md](../SKILL.md)
defines.

## One page

Use this path to add one page: a candidate that `sweep-corpus` hands over, or a page a person asks
for. Run the steps for that one candidate only:

1. Step 1 for the candidate's topic: find its sources with `search` and `list_documents`.
2. Step 3 for the candidate. Test candidacy, and check overlap against the initiative's existing
   pages (`list_documents` with `doc_type: "wiki"`). If an existing page answers the same
   question, propose refreshing that page instead ([mode-refresh.md](./mode-refresh.md)).
3. Steps 4 to 7 for the one page. The plan is the page's row, or the reason the candidate fails.
