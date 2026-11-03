---
name: maintain-wiki
description: "Maintain the LLM-generated wiki: bootstrap from source, ingest new documents, refresh stale pages, or remove pages with cleanup. Use when: building the wiki, a source doc changed, pages feel stale, or deleting wiki pages. NOT FOR: auditing wiki health, finding stale citations or coverage gaps (use lint-knowledge-base, which sweeps source, wiki and output together and routes findings back here)."
argument-hint: "Mode (generate/ingest/refresh/remove) + optional initiative slug + optional target (doc ID, wiki page path, or category)"
---

# Maintain Wiki

Orchestrates wiki generation and maintenance across four modes. The wiki (`wiki/`) is a persistent, LLM-maintained knowledge layer that synthesizes `source/` documents into interlinked topic pages.

Read `wiki/SCHEMA.md` at the workspace root before any write operation — it is the canonical reference for page types, frontmatter, content rules, and removal protocol.

## Shared Rules (All Modes)

### Editorial Principles

All write modes (generate, ingest, refresh) must apply the editorial judgment criteria in [editorial-framework.md](./references/editorial-framework.md) before planning or writing. This includes source authority weighting, page candidacy evaluation, overlap detection, and the quality bar. See [planning-examples.md](./references/planning-examples.md) for concrete examples of weak vs. strong page plans.

The wiki should feel authored, not assembled. Prefer fewer, stronger pages over many thin ones. Every page must answer a distinct reader question and synthesize across sources — not summarize individual documents.

For MCP-facing wikis, page economy must be balanced with task completion utility. A wiki that orients and constrains but does not help an external agent execute the most common tasks is incomplete.

A guide may intentionally overlap with a rule page when it answers a distinct execution question and converts constraints into an ordered, source-grounded procedure. Do not merge away a practical guide solely because it shares sources with its companion rule page.

During **generate** and **ingest**, identify the top 3–5 likely external-agent tasks for the scoped initiative and evaluate whether each task is covered by:

- a rule page only,
- a guide page only,
- both a rule page and a companion guide,
- or no page (gap).

If a rule page contains enough concrete implementation detail for repeated execution, explicitly evaluate whether that material should also be surfaced as a guide.

### Source / Frontmatter Integrity

For every wiki page, the frontmatter `sources` array must faithfully represent the source base of the page.

- Every source document ID cited in the page body must appear in frontmatter `sources`.
- Every ID in frontmatter `sources` must materially feed the page's thesis, sections, or explicit related-source context. Do not keep stale or speculative IDs in frontmatter.
- `sources` is not a loose bibliography. It is the machine-readable source contract used by ingest, refresh, coverage, and MCP consumers.

### Initiative Scoping

If the user names an initiative, restrict the entire operation to it:

| Initiative slug | Source root                  | `--initiative` flag   |
| --------------- | ---------------------------- | --------------------- |
| `<slug>`        | `source/initiatives/<slug>/` | `--initiative=<slug>` |

Slugs are auto-discovered from `source/initiatives/`. When scoped:

- All `list_documents`, `search`, and other MCP tool calls include the `initiative` parameter.
- All file globs root at `source/initiatives/<slug>/`.
- `sources` arrays only reference documents from the scoped initiative unless a cross-reference is explicitly necessary.

### Source Filtering & Citations

- Allowed/excluded statuses: `wiki/SCHEMA.md` § Source Filtering Rule. Use `list_documents` with a `status` filter to discover eligible sources.
- Source documents may have a `summary` field in frontmatter (where the initiative recommends it). Use `search` with topic keywords to discover relevant sources, then call `read_document` with the ID to read summaries for source triage — select which documents to synthesize without reading full bodies.
- Citation format, synthesis markers, provisional markers: `wiki/SCHEMA.md` § Content Rules.

### Approval Gates

Every mode that writes files must present a plan and **STOP for user approval** before proceeding.

### Finalization (every write mode)

1. Update `wiki/index.md` if pages were created or removed.
2. Append entry to `wiki/log.md`.
3. Call `rebuild_graph` to sync the knowledge graph (wiki pages are graph nodes).
4. Validate:
   - Call `validate` with `target: "xrefs"`.
   - Call `validate` with `target: "wiki"`, `checkSources: true`, `checkIndex: true` (both default off — needed to catch invented/stale source IDs and pages missing from `index.md`).

## Modes

| Mode         | Trigger Phrases                                                 | What It Does                                   | Reference                                         |
| ------------ | --------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------- |
| **generate** | "bootstrap wiki", "full refresh", "regenerate wiki"             | Full wiki generation from all eligible sources | [mode-generate.md](./references/mode-generate.md) |
| **ingest**   | "new ADR added", "update wiki for ADR-PROJ-xxxx", "source changed" | Targeted update after a source doc changes     | [mode-ingest.md](./references/mode-ingest.md)     |
| **refresh**  | "refresh page", "page is stale", "re-derive", "update concepts" | Re-derive wiki pages from their cited sources  | [mode-refresh.md](./references/mode-refresh.md)   |
| **remove**   | "delete wiki page", "remove page", "clean up page"              | Delete a wiki page with full reference cleanup | [mode-remove.md](./references/mode-remove.md)     |

Health checks are not here. `lint-knowledge-base` sweeps `source/`, `wiki/` and `output/` in one pass —
a stale page and the agent artifact derived from it are one drift chain, and auditing the wiki alone
leaves the artifact enforcing the old rule. Its findings route back to the modes above.

## Procedure

Classify mode from the table above (ask if ambiguous) → read the corresponding `references/mode-*.md` → execute with shared rules above.

## Cadence

| Frequency                 | Action                  | Mode       |
| ------------------------- | ----------------------- | ---------- |
| After each new ADR/RFC    | Ingest the new document | `ingest`   |
| After status transitions  | Refresh affected pages  | `refresh`  |
| Weekly/biweekly           | Health check            | `lint-knowledge-base` (separate skill) |
| After major restructuring | Full regeneration       | `generate` |

This skill is manual — it does not auto-trigger from `maintain-source`. Invoke it after source changes.
