---
name: triage-open-decisions
description: "Triage every open decision in one or more initiatives (RFCs in `draft` or `open`, ADRs in `draft`, `proposed`, or `blocked`) and give each a disposition with verbatim evidence: resolve, record as an ADR, reject, accept, accept after a named input, unblock, or keep. Judges RFCs and ADRs on one subject together, verifies every status-changing quote against its source, flags accepted decisions that rest on unaccepted ones, and writes one report with an order of work. Nothing changes status until a human approves each row. Use when someone asks to triage, sweep, review, or clean up open RFCs or proposed ADRs, asks what can be closed, accepted, or rejected, or prepares a handover, planning round, or governance review, even without the word 'triage'. NOT FOR: one known document's status change (maintain-source transition); agent reports (maintain-source review-reports); raw intake (maintain-source intake); workspace health (lint-knowledge-base); scoping one decision (research-topic)."
argument-hint: "One or more initiative slugs; optional ID list or doc type (rfc / adr) to narrow"
---

# Triage open decisions

**Intent:** decisions get proposed faster than anyone closes them. An RFC answered in a meeting stays
`open` because nobody wrote the ADR. An ADR in practice for months stays `proposed` while accepted
decisions already cite it as a governing rule. A draft overtaken by a later decision keeps being cited
as if it were live. This skill looks at every open decision at once, so the relations between them
(the RFC an ADR waits on, the ADR that would resolve an RFC) are judged together. It hands a human one
list of what to close, what to accept, what blocks what, and in which order.

**Required outcome:** every in-scope document has exactly one disposition with its evidence, every
status-changing disposition has been checked against its source, the report is written and shown, and
every row a human approved is handed to the skill that applies it. This skill changes no status and
edits no source document.

## Entry

| Condition | If missing |
|---|---|
| One or more initiative slugs, each with a `source/initiatives/<slug>/initiative.json` | Ask. Don't infer a slug from a product or team name. |
| `query_graph(command: "status")` reports `fresh: true` | Run `rebuild_graph` before the inventory, because batching and the load-bearing check read the graph. |

## Scope

The sweep covers live documents that still wait for a decision:

- RFCs in `draft` or `open`.
- ADRs in `draft`, `proposed`, or `blocked`.

EVIDs, reports, context, and plan documents aren't rows, and neither is any document that's already
`accepted`, `resolved`, `rejected`, `superseded`, or `archived`. All of them are evidence. Agent
reports have their own pipeline (`maintain-source review-reports`).

A narrowed request (an ID list, or one doc type) narrows the rows, not the reading. The triager still
reads the whole initiative for evidence, because the answer to a narrowed question usually sits in a
document outside the list.

## Constraints and known traps

- **Propose only.** This skill writes one report under `output/` and nothing else. Status changes,
  amendments, and repoints happen after the human's approval, through `maintain-source`, row by row.
- **Legal moves only.** Every proposed status change has to exist in
  [status-transitions.md](../maintain-source/references/lifecycle/status-transitions.md). These moves
  look natural but don't exist:
  - Superseding or archiving a `draft` or `proposed` ADR. Those exits belong to accepted ADRs. A dead
    draft or proposal leaves through `proposed` → `rejected`, with the overtaking decision named in
    its Context.
  - Accepting a `draft` ADR in one step. It goes `draft` → `proposed` → `accepted`, and the challenge
    gate runs before the second step.
  - Resolving or rejecting a `draft` RFC. It goes to `open` first, even when it resolves in the same
    pass.

  An illegal move either fails in `transition_status` or, written by hand, leaves the frontmatter and
  the folder disagreeing. Check plans, roadmaps, and handover documents for the same mistakes, because
  they repeat it to every reader. Report each one under "Corrections to other documents".
- **A partial answer doesn't resolve an RFC.** When an accepted ADR settles some of an RFC's
  questions, the RFC stays open, narrowed by a dated note to what's left. Resolving it would drop the
  remaining questions without anyone deciding them.
- **Known trap: RFCs and ADRs triaged separately.** An ADR's gate is often an open RFC, and an RFC's
  resolution is often a proposed ADR. Two passes judge each half without the other and contradict each
  other. Batch by subject, so both halves reach the same triager.
- **Known trap: the frontmatter date read as activity.** `date` records the last status change, and
  migrations or initiative splits rewrite it. Last activity is the latest of a dated note in the body,
  a changelog line naming the ID, a raw intake naming it, or a citation by a newer document.
- **Known trap: the unverified quote.** Triagers paraphrase. A disposition that changes a status rests
  on one deciding line in another document, and a misread line becomes a wrong transition. Check every
  such line yourself before the report goes out.
- **Known trap: the closed gap reported as open.** A document says a risk stands or a step is
  missing, and a later evidence record or changelog line closed it. Reporting the gap from the
  document alone sends a human after work that's done. Before a gap goes into the report, search for
  the newer record.
- **Known trap: bulk approval.** A long list invites "apply all". Each row moves a decision that
  someone owns, so approval is per row and you never preselect.
- **People as roles.** Name owners and deciders the way the initiative's own documents name them:
  `owners` and `reviewers` frontmatter, and the stakeholder map in `context/`. Keep judgments about
  people out of the report.

## Reason about

- **What the shape of the result says.** Many dormant rows mean the initiative proposes more than it
  decides. Many accept rows with load-bearing citations mean decisions are taken in practice and never
  recorded. Many keep-blocking rows sharing one gate mean that gate is the initiative's real
  bottleneck. Say which pattern holds in the report's Result section, because it tells the reader what
  to change, not only which rows to move.

## Before the approval

### 1. Take the inventory

For each initiative, call `list_documents` twice:

- `initiative: <slug>`, `doc_type: "rfc"`, `status: ["draft", "open"]`.
- `initiative: <slug>`, `doc_type: "adr"`, `status: ["draft", "proposed", "blocked"]`.

Query each type separately: `status: "draft"` also matches EVIDs, and `"open"` also matches reports.
Then cross-check the count against the files in `proposals/` and in `decisions/draft/`,
`decisions/proposed/`, and `decisions/blocked/`. A file whose frontmatter status and folder disagree,
or that the index doesn't list, is a hygiene finding in its own right.

If the inventory is empty, tell the human which queries and folders you checked and stop. Don't write
an empty report.

### 2. Batch by subject

Group the documents so that those that cite each other, or share a cited ID, land in one batch. Start
from each document's `links` and its `find_references` result, merge groups that share members, and
split any group above 6 documents along its weakest link. A document that touches two batches goes to
one batch and is listed as context in the other.

The cap exists because a triager reads each document in full plus everything that cites it. Past about
6 documents, the reading turns into skimming, and skimming is where partial answers get read as full
ones.

### 3. Dispatch the triagers

> Dispatch one `open-decision-triager` per batch, all in parallel. Pass: the batch IDs, the context
> IDs, the initiative slug or slugs, today's date, and the absolute paths of
> [dispositions.md](./references/dispositions.md),
> [status-transitions.md](../maintain-source/references/lifecycle/status-transitions.md), and
> [challenge-gate.md](../maintain-source/references/lifecycle/challenge-gate.md). Each triager returns
> one block per document in the row shape that `dispositions.md` defines, plus hygiene findings. It
> writes nothing.

If you can't dispatch sub-agents, because the runtime has none or you're running as one, read the
`open-decision-triager` agent definition (`.claude/agents/`, or `.kiro/agents/` in a Kiro mirror) and apply it
yourself, one batch at a time, finishing each batch before you start the next.

### 4. Reconcile the batches

After every batch returns:

- **Coverage.** Every inventory ID has exactly one block, and the counts add up.
- **Pairs.** When an ADR would resolve an RFC, the RFC's row names the ADR, and the ADR's row carries
  `resolves`. When one row depends on another batch's verdict, re-read it against that verdict.
- **Legality.** Every proposed move passes the legal-moves check.
- **Load-bearing proposals.** Collect every accepted document that cites an in-scope ADR as a
  governing rule (the `load_bearing` field). An accepted rule that rests on an unaccepted one cites a
  rule that isn't in force. These rows go first in the order of work.

### 5. Verify the status-changing rows

For every row whose disposition changes a status (resolve, record, reject, merge, accept, promote,
unblock), confirm that its deciding line exists and says what the row claims:

1. Write the `evidence` entries of those rows to a JSON array of `{ "row", "source", "quote" }`, in a
   scratch location. `source` is a document ID or a path relative to the workspace root.
2. Run `node <this skill's directory>/scripts/verify-quotes.mjs <file> --root <workspace root>`. It
   prints `PASS` with the file and line, `FAIL`, or `ERROR` for a source that doesn't resolve to one
   file, and exits 1 when anything fails.
3. For each `PASS`, read the lines around the match: the script proves the words exist, not that they
   mean what the row says.

A row that fails goes back to its triager, or is downgraded to a keep row that names the discrepancy.
Two failures in one batch mean that the triager's method drifted, so run that batch again.

Verify every status-changing row, not a sample, because these are the rows a human approves into the
corpus. Keep rows and hygiene findings don't need the script, which keeps the step short.

### 6. Write the report

Follow [report-template.md](./references/report-template.md). Write it to
`output/documents/<slug>/decision-triage-YYYY-MM-DD.md` for one initiative, or to
`output/documents/decision-triage-YYYY-MM-DD.md` when the sweep spans several. If an earlier triage
report exists for the same scope, read it first and say in the Result section what changed since.

## 👤 Approve

Present the following in the language the user writes in, or the one they asked for. The report keeps
the workspace's document language.

- The result table and the pattern it shows.
- The order of work.
- The verification result: rows checked, rows that failed, and what happened to them.
- Every row whose recommendation reverses an earlier recorded call, with the call it reverses.

The human approves, rejects, or defers each row. **Blocks:** no hand-off happens without an explicit
approval on that row.

## After the approval

Hand each approved row to the skill that applies it, with the row's evidence:

| Disposition | Hand to | With |
|---|---|---|
| resolve | `maintain-source transition`, RFC resolution | the resolving ADR, which gains `resolves` |
| record | `maintain-source create` for the ADR that records the answer, then `maintain-source transition` to resolve the RFC | where the answer is recorded |
| reject, merge | `maintain-source transition` to `rejected` | the overtaking document or the surviving RFC as the reason. A draft is promoted first. |
| accept | `maintain-source transition` to `accepted` | the pre-verdict. The full challenge gate runs there and the pre-verdict doesn't replace it. A draft is promoted first. |
| promote, unblock | `maintain-source transition` | the row's evidence |
| amendments, dated notes, repoints | `maintain-source create`, amendment path | the edit list from the report |

Keep rows hand off nothing. The report is their record.

## Verification

| Claim | Verified by | Does not prove |
|---|---|---|
| Every open decision was triaged | The inventory count equals the row count, and the folder count matches the index | That a document filed with the wrong status was caught, unless the folder check flagged it |
| Status-changing rows rest on real lines | Step 5: `verify-quotes.mjs` reports `PASS` for every quote, and the lines around each match were read | The judgment behind the keep rows |
| Every proposed move is legal | Each move checked against `status-transitions.md` | That the move is wise |
| This skill wrote nothing to `source/` | `git status -- source/` shows no change from this run | Edits made later by `maintain-source` |

## Completion

This skill is complete when:

- [ ] The inventory queries are recorded and the count reconciles with the folders.
- [ ] Every row has one disposition, verbatim evidence, and an owner named as a role.
- [ ] Every status-changing row was verified against its source.
- [ ] The report was written and shown, and each row carries an approval, a rejection, or a deferral.
- [ ] Every approved row was handed to its owning skill.
