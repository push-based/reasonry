# Dispositions

Every in-scope document gets exactly one disposition from the table for its type. Pick the most
conservative disposition the evidence supports. A wrong keep row costs one more sweep, but a wrong
resolve or reject row drops a question nobody decided.

## RFC dispositions

The following table lists the disposition for an RFC in `draft` or `open`, the evidence it needs, and
the status move it implies:

| Disposition | Use when | Evidence the row needs | Status move |
|---|---|---|---|
| resolve | An accepted ADR answers every open question in the RFC. | The ADR's ID and its deciding line, verbatim. | `open` → `resolved`. The RFC gains `succeeded_by`, and the ADR gains `resolves`. |
| record | The questions were answered (in dated notes, a meeting record, or a ruling), but no ADR records the answer. | Where the answer is recorded, verbatim. | Write the ADR, then resolve the RFC against it. |
| reject | The question no longer applies, or an accepted decision went another way. | The overtaking fact or ADR, verbatim. | `open` → `rejected`. |
| merge | Another open RFC asks the same question. | The surviving RFC and what moves into it. | The duplicate goes `open` → `rejected`, naming the survivor. |
| keep: blocking | The RFC is open, and named work waits on it. | The work and where the corpus records it as waiting. | None. Name the input that closes it and who provides it. |
| keep: active | The RFC is live, and nothing waits on it. | The latest activity. | None. |
| keep: dormant | Nothing depends on the RFC, and nothing has happened for a while. | The last-activity date. | None. Give a reactivation trigger, or recommend reject if the question died. |

Two rules sharpen the table:

- **Partial answers.** When an accepted ADR settles some questions and not others, the row is a keep
  row, and its next action is a dated note that narrows the RFC to what's left.
- **Shared questions.** One question shared by two RFCs isn't a merge. Move the question to one RFC
  and note the move in the other.

A live `draft` RFC also gets the `promote` flag (`draft` → `open`). A draft RFC that resolves or is
rejected goes through `open` in the same pass, because the lifecycle has no direct move from `draft`.

## ADR dispositions

The following table lists the disposition for an ADR in `draft`, `proposed`, or `blocked`:

| Disposition | Use when | Evidence the row needs | Status move |
|---|---|---|---|
| accept | The decision is agreed or in force in practice, nothing open blocks it, and the pre-verdict isn't `hold`. | The line that shows the agreement or the practice, verbatim, and the pre-verdict. | `proposed` → `accepted`. A draft goes through `proposed` first. |
| accept after | The decision is sound but waits on a named input: an RFC, a merge request, an evidence record, a ruling, or a confirmation. | The gate, who provides it, and where the corpus records the wait. | None until the gate clears. |
| reject | An accepted decision overtook or reversed it, or its content now lives elsewhere. | The overtaking ADR and its deciding line, verbatim. | `proposed` → `rejected`, with the reason in Context. A draft goes through `proposed` first. |
| unblock | The ADR is `blocked`, and the blocker is gone. | Where the blocker cleared, verbatim. | `blocked` → `accepted`. |
| keep: dormant | Nothing depends on the ADR, and nothing has happened for a while. | The last-activity date. | None. Give a reactivation trigger. |

Supersede and archive aren't on this list. Both apply only to accepted ADRs. An ADR whose content an
accepted decision absorbed is a reject row that names the absorbing decision.

### Amendments

Amendments are an attribute of a row, not a disposition. An accept or accept-after row lists the edits
the ADR needs before its gate:

- Citations of superseded, archived, or rejected documents.
- Decisions that practice or a later accepted ADR has overtaken.
- Rules with no actor, time, or pass condition.
- `links` that miss documents the body cites, and empty `reviewers`.

### Pre-verdict

For every accept and accept-after row, run the four searches and the applicability read from
`challenge-gate.md`, and name the queries you ran. Give one of `proceed`, `proceed with edits`, or
`hold`, with the reason. Read the applicability check yourself instead of dispatching its reader. The
result is a pre-verdict: the full gate runs again at acceptance, because the corpus can change between
the sweep and the approval.

### Load-bearing citations

For every ADR row, list the accepted documents that cite this ADR as a governing rule: a decision that
says "under ADR-X", "as ADR-X requires", or carries `refined_by` or a section that depends on it. A
citation in a "Related" line doesn't count. These citations set the order of work, because each one
is an accepted rule that rests on a rule that isn't in force.

## Row shape

Return one block per document in this shape:

```yaml
id: ADR-XXX-0000
title: <short title>
status: proposed (since YYYY-MM-DD)
last_activity: YYYY-MM-DD, <source of the date>
disposition: <one disposition from the tables>
promote: <true for a live draft, otherwise omit>
evidence:
  - source: <ID or path>
    quote: "<the deciding line, verbatim>"
    why: <one line>
closes_when: <the gate or the trigger, or n/a>
pre_verdict: <proceed | proceed with edits | hold>, <one line>  # ADR accept and accept-after rows only
amendments:
  - <edit>
owner: <role> decides, <role> acts
load_bearing:  # ADR rows only, [] when none
  - <accepted ID> <section>: <how it depends on this ADR>
resolves: [<RFC IDs>]  # ADR rows that would resolve an RFC on acceptance
next_action: <one concrete step, with its actor named as a role>
```

Quote verbatim, and give `source` as a document ID or a path relative to the workspace root, because
the orchestrator checks each status-changing quote with `scripts/verify-quotes.mjs` before the report
goes out. A paraphrase fails that check and sends the row back.

After the blocks, list hygiene findings: stale citations, `links` gaps, plans or handover documents
that state an illegal move or treat a proposal as accepted, missing provenance files, and documents
whose folder and status disagree. Finish with a "Not checked" list naming anything you couldn't read.
