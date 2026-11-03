# Mode: Ingest

Targeted wiki update after a source document is created, substantially updated, or changes status.

Before starting, read [editorial-framework.md](./editorial-framework.md) — it defines source authority, page candidacy, and quality bar that govern ingest decisions.

## Step 1: Resolve the Source Document

Call `read_document` with `id: "<id>"` to read the document and extract frontmatter.

Note the source's authority tier per [editorial-framework.md](./editorial-framework.md) § Source Authority Tiers.

## Step 2: Status Gate

| Status                                    | Action                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| `accepted`, `proposed`, `blocked`, `draft` | Proceed to Step 3                                                                          |
| `archived`                                | **STOP.** Tell user: archived docs don't feed the wiki. Use **refresh** to update citers.  |
| `superseded`                              | **STOP.** Tell user: ingest the superseding doc instead. Use **refresh** to update citers. |

## Step 3: Find Affected Wiki Pages

1. Call `search` with key concepts from the source document to find wiki pages that discuss the same topic — this catches semantic matches that graph links miss.
2. Call `find_references` with `id: "<id>"` for direct structural references — wiki pages that cite this source.
3. Call `query_graph` with `command: "descendants", id: "<id>"` for the full transitive set — all nodes affected if this source changes (includes indirect effects).

Scope results to `wiki/` files. The `descendants` command reveals indirect effects that `find_references` alone misses — e.g., a wiki page that cites another source which links to the changed source. (Use `descendants`, not `impact`, here: `impact` returns only direct dependents, but ingest needs the full downstream closure.)

Also check: does this doc's topic relate to wiki pages that don't yet cite it?

## Step 4: Semantic Impact Assessment

Before classifying mechanical actions, assess what this source change means for the wiki's knowledge surface:

| Question                                                                                         | If Yes                                                                    |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Does this source change an existing page's core thesis?                                          | The page needs rewriting, not patching                                    |
| Does it only enrich an existing section?                                                         | Targeted content addition is sufficient                                   |
| Does it introduce a contradiction with existing wiki content?                                    | Surface the contradiction explicitly (SCHEMA.md § Contradictions)         |
| Does it convert provisional content to canonical?                                                | Remove provisional markers; strengthen the affected sections              |
| Does it justify a new standalone page?                                                           | Apply the candidacy test from editorial-framework.md                      |
| Does it eliminate the need for a separate page?                                                  | Consider merging the affected page into another                           |
| Does it materially improve support for a likely external-agent task that currently has no guide? | Evaluate a companion guide candidate using the guide candidacy supplement |

## Step 5: Classify Actions

Based on the semantic assessment, classify each affected page:

| Situation                                                               | Action                                                     |
| ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| Wiki page cites this source → thesis changed                            | Rewrite sections derived from this source                  |
| Wiki page cites this source → content enriched                          | Update sections derived from this source                   |
| Wiki page should cite this source but doesn't                           | Add content + add source to frontmatter `sources`          |
| No wiki page covers this topic                                          | Propose a new page (must pass candidacy test)              |
| Source status changed (e.g. proposed → accepted)                         | Remove provisional markers from relevant wiki content      |
| Source introduces contradiction                                         | Add contradiction marker to affected pages                 |
| Rule page now contains enough grounded procedure for repeated execution | Propose a companion guide, even if sources overlap heavily |

## Step 6: Present Plan & Approve

Present tables:

- **Pages to update** — `Page | Action | Impact (thesis change / enrichment / provisional removal)`
- **New pages to create** — `Page | Reader Question | Canonical Sources | Confidence` (must pass candidacy test)
- **Task support changes** — `Task | Current Coverage | Proposed Coverage | Why`
- **No changes needed** (if any, with brief explanation)

**STOP. Wait for user approval.**

## Step 7: Apply & Finalize

1. Edit existing pages — update sections, ensure citations, update frontmatter `sources` arrays.
2. Reconcile frontmatter `sources` with page body citations and related-source context — add newly cited IDs, remove stale IDs that no longer materially feed the page.
3. Create new pages per SCHEMA.md conventions. Verify against quality bar from editorial-framework.md.
4. Update `last_updated` and `last_operation: ingest` on all modified pages.
5. Update `## Related Sources` tables — add new source IDs to existing rows or add new rows.
6. **Self-consistency read.** Per page created or edited, dispatch the `document-self-consistency-reader` sub-agent:

   > "target: '<wiki page path>'; doc_kind: wiki; changed_sections: [<headings this ingest touched — omit for newly created pages>]. named_checks: [<the counts this page states, and the sections whose claims the new source's content crosses>]. Report intra-document defects, distinguishing them from provisional blocks and deliberately surfaced contradictions. Do not fix anything."

   Folding a new source into an existing page is an amendment: the edit is checked against the new source, never against what the page already said. **One dispatch per page, no re-dispatch after fixing.** Read the whole envelope, then fix in a single pass with each finding's `propagation_targets` in hand, updating every section that referenced the changed text in that same pass. Re-reading after fixes does not converge — the reader's own § Why there is no second read carries the measurement — the read has no oracle, so another round buys more edits, not fewer defects.
7. Update `wiki/index.md` for new pages and for existing pages whose topic scope or source set changed significantly.
8. Append to `wiki/log.md`: `## [YYYY-MM-DD] ingest | <source ID>` with source title, impact assessment summary, updated pages, created pages.
9. Call `rebuild_graph` to sync the graph (wiki pages are graph nodes — keeps coverage/impact current).
10. Validate:
   - Call `validate` with `target: "xrefs"`.
   - Call `validate` with `target: "wiki"`, `checkSources: true`, `checkIndex: true`.
