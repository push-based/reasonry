# Mode: transition

Change a document's status, with everything that comes with it: the frontmatter, the banner, the
references, and for an ADR, the challenge gate. This mode also applies two kinds of plan that
`sweep-corpus` produces: triage outcomes and consolidation plans.

Each status change is one question to the person ([conversation.md](../conversation.md)), even
inside a plan. Apply it only after the answer.

## 1. Pick the move

| What is true | Move | Where |
| --- | --- | --- |
| The document's status changes | A status move from [statuses.md](../lifecycle/statuses.md) | Steps 2–5 |
| A successor took over part of the document, which still governs the rest | Partial supersession, no status change | [statuses.md](../lifecycle/statuses.md) § Not a retirement |
| An accepted ADR answers an RFC | RFC resolution | Step 4 |
| A report was acted on or declined | Closing a report | Step 4 |
| The document should never have existed | Removal | [mode-remove.md](./mode-remove.md) |

A document that was once valid retires; it isn't removed.

## 2. Check the move

Check the move against [statuses.md](../lifecycle/statuses.md) § Moves per type and the type's
statuses in `get_config`. If the move isn't listed, say why and name the move that gets there.

## 3. Accepting an ADR: run the gate

For `draft → accepted`, run the [challenge gate](../lifecycle/challenge-gate.md) first. The gate
ends with the person's answer and the `## Challenge` section. Carry on only if the answer is
accept, or reject.

## 4. Run the move

Call `transition_status` with `id`, `to_status`, and `execute: false`. For `superseded`, pass
`succeeded_by` for a successor, or `reason` when nothing replaces the document. The tool writes
neither field for any other status. Show the preview, then call again with `execute: true`.

Then finish what the tool doesn't write:

| Move | By hand |
| --- | --- |
| Supersede, absorb, retire | Replace the one-line banner with the scoped one ([statuses.md](../lifecycle/statuses.md) § Retiring a document) |
| Reject an ADR | State the reason in Context |
| Resolve an RFC | Add `resolves: [<RFC>]` to the ADR if it isn't there. That field is the only record of the resolution: the RFC gets no field and no banner. Make sure the ADR's Decision answers the question. If the ADR answers only part of the RFC, keep the RFC open and update its body instead |
| Reject an RFC | State the reason at the top of the body. For a duplicate, name the RFC that holds the question |
| Close a report | Call `transition_status` with `to_status: resolved` and `resolution` ([statuses.md](../lifecycle/statuses.md) § Closing a report). Do the work the report asks for first, in the mode that does it |

## 5. Clean up

- After a retirement, run [reference-hygiene.md](../lifecycle/reference-hygiene.md).
- Run `rebuild_graph`, then `validate`. Done means no errors for the documents you touched.

## Applying a triage outcome

`sweep-corpus` proposes one outcome per open document, and the person confirms each. Apply them
one at a time:

| Type | Outcome | Apply it as |
| --- | --- | --- |
| ADR | `accept` | Step 3: the full gate, whatever the row's pre-verdict ([challenge-gate.md](../lifecycle/challenge-gate.md) § A pre-verdict from a triage pass), then the move |
| ADR | `accept after` | No status change. Write the condition, with its owner as a role, into the ADR's `waits_on` field through `upsert_document`; the next pass checks it |
| ADR | `reject` | Move to `rejected`, reason in Context |
| ADR | `keep` | No change. Report the reason and the next step, one line each |
| RFC | `resolve` | RFC resolution with the ADR the outcome names |
| RFC | `record` | The answer exists but no ADR holds it: write the ADR in [create mode](./mode-create.md), then resolve the RFC with it |
| RFC | `reject` | Move to `rejected`. For a duplicate, name the surviving RFC |
| RFC | `keep` | No change. Report the reason and the next step |

## Applying a consolidation plan

`sweep-corpus` proposes one disposition per document in a redundant or conflicting group. A
disposition that retires a document is one question at a time; `keep` and `update` arrive in the
batch ([conversation.md](../conversation.md)). Apply each after its answer:

| Disposition | Apply it as |
| --- | --- |
| `keep` | No status change. Fix the references the plan names |
| `update` | Edit the body in place with `upsert_document`, as the plan says, then `validate`. An amendment, a dated note, or a repointed reference from another `sweep-corpus` step is applied the same way |
| `reject` | For a provisional member: apply it as the triage outcome `reject` in [§ Applying a triage outcome](#applying-a-triage-outcome) |
| `merge-into <target>` | Move the named passages into the target first. Then retire this document with `succeeded_by: [<target>]` and an *Absorbed* banner |
| `supersede <successor>` | Retire this document with `succeeded_by: [<successor>]` |
| `retire` | Retire with a `reason` and no successor |

Before you retire a document that carries tags from more than one domain, check whether it holds a
distinct decision for the other domain. If it does, ask whether to split it first: retiring it here
would remove a decision from a group nobody reviewed.

## Returns

| Field | Value |
| --- | --- |
| Document | The ID and its new status, or "no change" with the reason |
| Gate | For an accepted or rejected ADR, the outcome recorded in `## Challenge` |
| Side effects | Fields written, banner text, references repointed |
| Validation | The `validate` result |
