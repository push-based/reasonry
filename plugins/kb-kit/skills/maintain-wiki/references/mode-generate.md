# Mode: Generate

Full wiki bootstrap or regeneration from all eligible source materials. Use for initial creation, post-restructuring rebuilds, or periodic full refresh.

Before starting, read [editorial-framework.md](./editorial-framework.md) — it defines source authority, page candidacy, quality bar, and anti-patterns that govern planning and writing.

## Step 1: Scope & Discover Sources

Set `SOURCE_ROOT=source/initiatives/<slug>` if scoped, else `source/initiatives/*`.

**ADRs by status** (add `initiative` parameter when scoped):

1. Call `list_documents` with `doc_type: "adr", status: "accepted"` (and optionally `initiative`).
2. Call `list_documents` with `doc_type: "adr", status: "proposed"` (and optionally `initiative`). Repeat for `blocked` and `draft`.

**Exclude** archived and superseded ADRs — verify explicitly.

**Additional sources** (read directly, substitute `$SOURCE_ROOT`):

- RFCs: `$SOURCE_ROOT/proposals/RFC-*.md`
- Evidence: `$SOURCE_ROOT/evidence/EVID-*.md`
- Context: `$SOURCE_ROOT/context/{charter,glossary,stakeholders,constraints}.md`
- Plan: `$SOURCE_ROOT/plan/{roadmap,workstreams,dependencies,rollout-plan}.md`

**Source triage:** Call `search` with topic keywords to discover relevant sources, then call `read_document` with the ID to read summaries before reading full documents. Select which sources to read in full based on summary relevance.

## Step 2: Analyze Source Landscape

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
- **Provisional areas** — topics that depend on proposed/blocked/draft sources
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
| <task> | <frequency / risk / MCP usefulness> | <source-id>, <source-id>  | rule / guide / both / none-yet |
```

This artifact is a working document for planning — not a wiki page.

## Step 3: Plan Pages with Candidacy Evaluation

Using the source landscape, plan candidate pages. Do NOT map one page per source cluster by default.

For each candidate page, determine:

- **Page path** and **category** (per SCHEMA.md § Page Types)
- **Reader question** — one sentence stating what the page answers
- **Canonical sources** — tier 1–2 sources grounding the thesis
- **Provisional sources** — tier 5–6 sources that extend or qualify
- **Confidence** — high / medium / low (per editorial-framework.md § Confidence Scoring)

Also evaluate whether a candidate should have a **companion guide**. A companion guide is justified when:

- the likely agent task is frequent or costly to get wrong,
- the execution path can be grounded in cited sources,
- and the guide answers a distinct `How do I...` question even if it shares most sources with a rule page.

**Apply the candidacy test** from [editorial-framework.md](./editorial-framework.md) § Page Candidacy Test to every candidate. Drop or merge candidates that fail.

**Apply the guide candidacy supplement** from [editorial-framework.md](./editorial-framework.md) to any task-oriented guide candidate. Do not suppress a guide solely because its sources overlap heavily with a companion rule page.

**Check for overlap** between candidates using [editorial-framework.md](./editorial-framework.md) § Overlap Detection. Resolve overlap before presenting the plan.

**Contradictions** detected in Step 2 should influence page structure:

- A contradiction may justify a dedicated context page
- A contradiction may require a provisional block in a rule page
- A contradiction may force a scope split between canonical practice and emerging proposals

Consult [planning-examples.md](./planning-examples.md) for concrete examples of weak vs. strong plans.

Initiative overview lives at `wiki/<initiative>/overview.md`, not in a category subfolder.

## Step 4: Present Editorial Plan & Approve

Present the plan in this format:

```markdown
### Page Plan — <initiative>

| #   | Page Path | Category | Reader Question | Canonical Sources | Provisional Sources | Confidence | Overlap Notes |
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
| <task> | rule / guide / both / none-yet | <page path(s)>  | <brief note> |
```

End with total page count, source count, and a brief rationale for the page set as a whole.

If any high-frequency task is left as `none-yet`, explain whether that is due to weak source support or an explicit editorial decision.

**STOP. Wait for user approval.**

## Step 5: Generate Pages

Create in order: rules → guides → context → initiatives.

Per page:

1. Read all cited source documents in full
2. Synthesize content per SCHEMA.md § Content Rules and page structure conventions
3. Write frontmatter: `initiative`, `summary`, `category`, `intent`, `sources`, `agent_refs` (if applicable), `last_updated`, `last_operation: generate`
4. Reconcile frontmatter `sources` with the page body:
   - every source ID cited in body content must appear in `sources`
   - remove IDs from `sources` that do not materially feed the page's content or explicit related-source context
5. Mark content from tier 5–6 sources as provisional
6. Add `## Related Sources` table (see SCHEMA.md § Related Sources Section)
7. Verify the page meets the quality bar from [editorial-framework.md](./editorial-framework.md) § Quality Bar
8. For guide pages, verify that the ordered steps are traceable to cited sources and that the page materially increases task executability relative to related rule pages

## Step 6: Post-Generation Audit

### 6a: Per-page self-consistency read

Every check below compares a page to something external — its sources, the other pages, the graph.
Nothing compares a page to **itself**, and a generated page can miscount its own list or contradict
itself section to section while passing all of them.

**Sub-agent dispatch, one per generated page:** dispatch the `document-self-consistency-reader`
sub-agent with:

> "target: '<wiki page path>'; doc_kind: wiki. Read it whole and report intra-document defects across
> the six core classes. named_checks: [<every count this page states, and every pair of sections whose
> claims cross>]. Distinguish defects from provisional blocks and surfaced contradictions, which are
> the page doing its job. Do not fix anything."

**Fill `named_checks` per page** — you generated it, so you know which figures it asserts and which
sections restate each other. Named checks narrow the reader's attention without narrowing its scope;
all six classes still run.

Dispatch these in parallel while working through the rest of this step. Fix `changes_behaviour: true`
defects before Step 7; a page that contradicts itself is worse than a missing page, because an agent
consuming it cannot tell which half to follow.

**One dispatch per page. Do not re-dispatch after fixing.** Read the whole envelope, then apply the
fixes as a single editing pass, checking each finding's `propagation_targets` and updating every
section that referenced the changed text in that same pass. Then stop.

Re-reading after fixes does not converge — measured, across nine consecutive reads: every document
rose on its final pass and none reached a clean one. The reader's own § Why there is no second read carries the figures. The read has no
oracle, so more rounds means more edits on findings of unmeasured precision, not fewer defects.

Read **severity**, not the finding count. A page dense with tables will almost always return
something, and an empty envelope is not a pass certificate.

Generated pages need this more than authored ones: they carry the same exposure with less human
attention on the way out.

### 6b: Set-level review

After all pages are written, review the set:

- **Coverage verification** — call `query_graph` with `command: "coverage"` to confirm no accepted ADRs were missed by the wiki.
- **Overlap check** — do any two pages answer substantially the same question? If so, merge before finalizing.
- **Quality bar** — does each page synthesize across sources, or did any degrade into single-ADR summaries? Rewrite if needed.
- **Thin page check** — any page with <3 substantive paragraphs likely failed the candidacy test. Consider merging.
- **Contradiction coverage** — were all contradictions from Step 2 surfaced in the appropriate pages?
- **Source/frontmatter reconciliation** — does each page's `sources` array exactly match the source IDs materially used in the body and related sources section?
- **Task coverage** — can an external MCP agent complete the high-frequency tasks from Step 2 without reconstructing procedures from multiple rule pages? If not, add or strengthen guides before finalizing.

## Step 7: Finalize

1. Populate `wiki/index.md` (all pages by category).
2. Append to `wiki/log.md`: `## [YYYY-MM-DD] generate | <summary>` with page count, source count, page list, validation results.
3. Validate:
   - Call `validate` with `target: "xrefs"`.
   - Call `validate` with `target: "wiki"`.

   Fix broken references before completing.
