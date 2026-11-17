# Statuses

How a document moves between statuses, and how it retires. The status names here are the preset's.
`get_config` lists the names a workspace uses for each type: the first status is where a new
document starts, and `live: true` marks a status a reader acts on.

A document is *provisional* when it's a decision or an open question in its type's first status (in
the preset, a `draft` decision or an open question in `open`). Any other document in a `live` status
*binds*.

The status lives in the frontmatter only. A document never moves to another folder when its status
changes.

## Moves per type

| Type | From | To | When | What else happens |
| --- | --- | --- | --- | --- |
| Decision | `draft` | `accepted` | The person accepts it after the [challenge gate](./challenge-gate.md) | The gate's outcome goes into `## Challenge` |
| Decision | `draft` | `rejected` | The person declines it | The reason goes into Context |
| Decision | `accepted` | `superseded` | Another decision replaces it, or it stopped applying | `succeeded_by`, or a `reason` when nothing replaces it |
| Open question | `open` | `resolved` | An accepted decision answers it | `resolves: [<open question>]` on the decision. Nothing on the open question |
| Open question | `open` | `rejected` | The question is dropped, or another open question holds it | The reason, and the surviving open question for a duplicate |
| Evidence document | `active` | `superseded` | Newer evidence measures the same thing | `succeeded_by` names the newer evidence document |
| Report | `open` | `resolved` | The maintainers acted on it, or declined it | A `resolution` block |
| Charter, context, plan | `active` | `superseded` | The file no longer describes the initiative | `succeeded_by` or a `reason` |

A decision that waits on an outside condition stays `accepted`. Its `waits_on` field states the
condition, and `sweep-corpus` checks it on each pass. A decision that isn't ready stays `draft`.

## Retiring a document

**Everything is written on the retiring document. Nothing is written on its successor.** The graph
derives the other direction, and a reverse field would declare one relation twice. Open question
resolution is the one exception: the answering decision asserts the relation with `resolves`, so the
open question gets no field and no banner.

| Pattern | Status | Field on the retiring document | The banner says |
| --- | --- | --- | --- |
| Supersede | `superseded` | `succeeded_by: [<ID>]` | What the successor took over, and whether it reversed the decision or absorbed it |
| Absorb (a merge moved the content) | `superseded` | `succeeded_by: [<target>]` | *Absorbed*: the content now lives in the target |
| Retire with no successor | `superseded` | none; `transition_status` takes a `reason` | Why it stopped applying |

For `superseded`, `transition_status` writes the status, the date, `succeeded_by` or the `reason`,
and a one-line banner. For any other status, it writes only the status and the date. The banner
records that a successor exists, not how much it took. Replace it with the sentence a later reader
acts on:

```markdown
> ⚠️ **Superseded by <ID>** on YYYY-MM-DD. <what the successor took over>
> ⚠️ **Absorbed into <ID>** on YYYY-MM-DD. The original stays for ID traceability.
> ⚠️ **Superseded** on YYYY-MM-DD: <why it stopped applying>
```

After a retirement, clean the references that point at the document:
[reference-hygiene.md](./reference-hygiene.md). The succession fields are exempt: `succeeded_by`,
`resolves`, and `refined_by` are meant to point at retired documents.

**Retire, don't delete.** Deletion is only for a document that should never have existed:
[mode-remove.md](../modes/mode-remove.md).

## Not a retirement

Two relations keep the older document live. Both are top-level fields on the **older** document,
and neither has a reverse field.

| Pattern | Field | Status |
| --- | --- | --- |
| Partial supersession | `succeeded_by: [<ID>]` | Stays live. A live status next to `succeeded_by` is what marks the supersession as partial |
| Refinement | `refined_by: [<ID>]` | Both stay live |

For a partial supersession, add a banner that says which part the successor owns and which part
this document still governs. No tool writes this case: edit the frontmatter, then run `validate`.

## Closing a report

A report closes as `resolved` through `transition_status` with `to_status: resolved` and a
`resolution`: `action` (`source-updated`, `wiki-refreshed`, `evidence-added`, or
`no-action-needed`), `note` (what was done, or why nothing was), and optionally `resulting_docs`
(the IDs the fix created or changed) and `resolved_by` (a role; the default is `maintainer`). The
tool writes the frontmatter `resolution` block with today's date and puts the note under the
report's `## Resolution` heading in place of the placeholder. A declined report is `resolved` with `action: no-action-needed` and the reason in `note`. `severity`
on an open report marks that a person has read it. A report that is real but not yet fixed stays
`open` with its severity.
