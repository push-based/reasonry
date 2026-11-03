# Mode: Refresh

Re-derive wiki pages from their cited sources. Use when a page feels stale, multiple cited sources changed, lint flagged stale citations, or refreshing an entire category.

Before starting, read [editorial-framework.md](./editorial-framework.md) — refresh is thesis re-evaluation, not mechanical citation replacement.

## Step 1: Identify Target Pages

User provides one of:

- Specific page path(s): `wiki/<initiative>/rules/cache-invalidation.md`
- A category: "refresh all rules" → all files in `wiki/<initiative>/rules/`
- A source ID: "refresh pages citing ADR-PROJ-0024"

If refreshing by source ID:

1. Call `find_references` with `id: "<id>"` for direct references.
2. Call `query_graph` with `command: "descendants", id: "<id>"` to check downstream cascade — other docs that depend on this source.
3. Call `search` with key concepts from the source to discover related pages that may also need refresh beyond direct graph links.

The `descendants` output reveals wiki pages and other sources that may need cascading updates beyond the direct citers.

## Step 2: Audit Sources

For each target page, read its frontmatter `sources`. For each cited source:

Call `read_document` with `id: "<id>"` to check current status and content.

Classify each source:

| Source Status                 | Action                                                 |
| ----------------------------- | ------------------------------------------------------ |
| `accepted`                    | Keep — read current content                            |
| `proposed`, `blocked`, `draft` | Keep — mark derived content as provisional            |
| `superseded`                  | Follow the source's top-level `succeeded_by` — one hop per entry, so walk it until a successor has none — then re-derive from the live tip(s). Several successors means the original was split; read all of them |
| `archived`                    | Remove citation and derived content                    |
| Not found                     | Flag as broken reference                               |

Present per page: `Source ID | Status | Action` (keep/replace/remove/broken).

## Step 3: Thesis Re-evaluation

Before rewriting, assess whether the page still deserves its current shape:

| Question                                                      | If No                                                       |
| ------------------------------------------------------------- | ----------------------------------------------------------- |
| Does this page still answer the same reader question well?    | Reframe the page around the question the sources now answer |
| Has the source base changed enough to warrant a scope change? | Adjust scope — broaden, narrow, or redirect                 |
| Should this page be merged into another page?                 | Propose merge in the diff plan                              |
| Should this page be split into multiple pages?                | Propose split with candidacy test for each new page         |
| Does the page still pass the candidacy test?                  | Consider removing (use remove mode) or merging              |

Apply the candidacy test from [editorial-framework.md](./editorial-framework.md) if the source base changed substantially.

## Step 4: Present Diff Plan & Approve

Summarize per page:

- Sources added / removed / replaced
- Thesis change: unchanged / reframed / scope adjusted
- Content sections to rewrite / add / remove
- Structural recommendation: keep as-is / merge / split / remove

**STOP. Wait for user approval.**

## Step 5: Apply & Finalize

1. Rewrite page content from current sources per SCHEMA.md § Content Rules.
2. Update frontmatter: `sources` (add/remove IDs), `last_updated`, `last_operation: refresh`.
3. Reconcile frontmatter `sources` with page body citations and related-source context — no cited source ID should be missing from `sources`, and no stale unused ID should remain.
4. Re-derive `## Related Sources` table — remove archived/superseded IDs, add superseding IDs.
5. Update cross-links to other wiki pages if needed.
6. **Self-consistency read.** A refresh rewrites *part* of a page against a changed source, and the rewrite is checked against that change — never against the rest of the page. This is the highest-risk surface in the wiki for internal contradiction. Per refreshed page, dispatch the `document-self-consistency-reader` sub-agent:

   > "target: '<wiki page path>'; doc_kind: wiki; changed_sections: [<headings this refresh rewrote>]. named_checks: [<the counts this page states, and the sections that cite what the refresh rewrote>]. Report intra-document defects, distinguishing them from provisional blocks and deliberately surfaced contradictions. Do not fix anything."

   Fix `changes_behaviour: true` defects before continuing — a half-refreshed page that states both the old and new thesis is worse than a stale one, because a consuming agent cannot tell which half is current. **One dispatch per page, no re-dispatch after fixing.** Read the whole envelope, then fix in a single pass with each finding's `propagation_targets` in hand, updating every section that referenced the rewritten text in that same pass; a repair that is not propagated is the most common way a refreshed page acquires a new contradiction, and there is no second read behind it. Re-reading after fixes does not converge — the reader's own § Why there is no second read carries the measurement.
7. Update `wiki/index.md` if the page's topic scope or source set changed significantly.
8. Append to `wiki/log.md`: `## [YYYY-MM-DD] refresh | <page path(s)>` with refreshed pages, thesis changes, sources replaced/removed, sections rewritten.
9. Call `rebuild_graph` to sync the graph (wiki pages are graph nodes — keeps coverage/impact current).
10. Validate:
   - Call `validate` with `target: "xrefs"`.
   - Call `validate` with `target: "wiki"`, `checkSources: true`, `checkIndex: true`.
