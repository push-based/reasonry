# Report template

The report is for the people who approve the rows, and they read it top-down. Lead with the result,
then what to do first, then the detail. Keep each table to rows of three or more facts, and move long
reasoning into a list after the table. Write people as roles. Follow the workspace's writing
standards.

Use this skeleton, and drop any section that has nothing in it:

````markdown
# Decision triage: <initiative slug or slugs>, <Month D, YYYY>

<One paragraph: how many documents the sweep covered, by type and status; what it read for each
(the full text, every citing document, the raw intakes, the changelogs); that every status-changing
row was checked against its source; and that no document changed status.>

## Result

<One sentence on the pattern the result shows (see "Reason about" in SKILL.md). When an earlier
triage of the same scope exists, one sentence on what changed since.>

| Disposition | Count | Documents |
|---|---|---|
| Resolve | N | <IDs> |
| ... | | |

<The cross-cutting facts that set the order of work, as a short list:
- Accepted documents that rest on unaccepted ones (load-bearing citations), with the section each
  relies on.
- Work that open decisions block, grouped by the decision that blocks it.
- Any recommendation that reverses an earlier recorded call, with the call it reverses.>

## <Disposition group>

<One section per group present: Resolve and record, Reject, Accept, Accept after a named input,
Keep blocking, Keep active, Keep dormant. Introduce each table with a sentence.>

| Document | Evidence | Closes when | Owner |
|---|---|---|---|
| <ID and short title> | <the deciding line, quoted, with its source> | <the gate or trigger> | <role> |

<For accept and accept-after groups, follow the table with the edits each document needs before its
gate, one bulleted entry per document.>

## Order of work

<A numbered list. Load-bearing proposals come first. An RFC and the ADR that resolves it share one
step. Each step names its actor as a role.>

## Agenda

<Only when the request names a meeting or a forum. List the rulings that the forum has to make, in
the order of work, each with the rows it settles and who has to be in the room. Leave out rows that
need no ruling.>

## Proposed corpus changes

<A numbered list of every status move, dated note, amendment, and repoint the rows imply, each with
its target document. End with: "None of them has been applied.">

## Corrections to other documents

<Plans, roadmaps, handover documents, or status pages that state an illegal move or a stale state:
quote the line, then give the correction.>

## Corpus-hygiene findings

<Grouped under headings such as Missing provenance, Stale plans and context, Links and reviewers, and
Other findings.>

## Verification

<Rows checked against their sources, rows that failed and what happened to them, and anything the
sweep couldn't read.>
````
