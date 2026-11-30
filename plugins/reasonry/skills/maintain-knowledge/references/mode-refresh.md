# Mode: refresh

Re-derive pages from their current sources. Refresh is a fresh look at the page's thesis, not a
swap of citations: read [editorial-framework.md](./editorial-framework.md) first.

## 1. Find the pages

Take the target from the request, or from `validate`:

| Request | Pages |
| --- | --- |
| None, or "refresh what's stale" | Each page `validate` warns about: `wiki_page_stale` (a source changed after the page was generated) and `wiki_source_drift` (a source was superseded or rejected) |
| A page path | That page |
| A source ID | `find_references` on the ID for the pages that cite it, and `search` on its key concepts for pages that cover it without citing it |
| A type, such as "all guides" | Each page of the initiative with that `type` |

## 2. Audit the sources

For each page, call `read_document` on each entry in `sources`, and classify it:

| Source | Action |
| --- | --- |
| Provisional: a decision or an open question in its type's first status (in the preset, a `draft` decision or an `open` question) | Keep, and mark what it feeds as provisional |
| Binding: any other `live` source, such as an `accepted` decision or an `active` evidence document or charter | Keep, and read the current content. `Last changed` shows when it changed |
| Binding, with `succeeded_by`: a partial supersession | Keep it for the part its banner leaves to it, and re-derive the rest from the successors |
| `superseded` | Follow `succeeded_by` to the end of the chain and re-derive from the live successors. Several successors mean the source was split: read all of them |
| Retired with no successor, or rejected | Remove the citation and what it fed |
| Not found | A broken reference: say so |

## 3. Re-evaluate the thesis

| Question | If no |
| --- | --- |
| Does the page still answer the same reader question well? | Reframe it around the question the sources now answer |
| Is the scope still right for the source base? | Broaden, narrow, or redirect it |
| Should it stay one page? | Propose a merge or a split; each new page passes the candidacy test |
| Does it still pass the candidacy test? | Propose removing or merging it |

## 4. Agree the plan

Show one batch ([conversation.md](../../maintain-source/references/conversation.md)): per page, the
sources added, removed, or replaced, the thesis change, the sections to rewrite, and any merge,
split, or removal. Wait for the answer.

## 5. Apply

1. Rewrite the page from its current sources.
2. Update `sources`, and set `generated` to
   `{ at: <now, with offset>, by: "process:maintain-knowledge" }`, also on a page another process
   generated. Reconcile `sources` with the body.
3. Rebuild `## Related Sources`, and fix links to other pages.
4. Run `rebuild_graph`, then `validate`. Done is as "Finish with" in [SKILL.md](../SKILL.md)
   defines it.

## Returns

| Field | Value |
| --- | --- |
| Pages | Each refreshed page, with its thesis change |
| Sources | Added, removed, and replaced per page |
| Structure | Merges, splits, or removals proposed and their answers |
| Validation | The `validate` result |
