# Mode: Transition

Move a document out of the state it is in, with all side effects: frontmatter, file move, banner, references, changelog.

## Step 1: Pick the exit

Every exit is one of these. Pick it before touching anything — the rest of this file branches here.

| What is true | Exit | Where |
| --- | --- | --- |
| The document is still valid; its status changes | status transition | Steps 2–8 |
| A successor took over part of it, and it still governs the rest | partial supersession — no status change | Step 6 |
| An accepted ADR settled it (RFC only) | resolution | Step 7 |
| **The document should never have existed** — created in error, a duplicate, a test artifact | **removal** | § Removal |

Removal is the only exit that keeps nothing, and it is the rare one. A document that was once valid is
archived or superseded, never deleted — [status-transitions.md](../lifecycle/status-transitions.md)
§ Retiring a Document covers the three exits that preserve it. If you are choosing between archive and
delete, choose archive.

## Step 2: Validate the Transition

Check legal transitions from [status-transitions.md](../lifecycle/status-transitions.md). If illegal, explain why and suggest the correct path.

## Step 3: Challenge Gate (mandatory for ADR → accepted)

Before accepting an ADR, run the [challenge gate](../lifecycle/challenge-gate.md): four searches (reversals, conflicts with governed decisions, evidence currency, open threads), **plus a fifth check — an applicability read of the ADR against itself** — and a recorded verdict. A `hold` verdict stops the acceptance; collateral problems found in *other* docs are recorded as reports, not fixed inline. The gate names the route.

The first four checks are all cross-document. The fifth is the only one that asks whether the decision about to bind can actually be **executed** — whether each rule names an actor, a time, and a pass condition. A document can pass all four searches, contradict nothing, and still be unenforceable.

Skip this step for supersede / archive / block transitions and for RFC/EVID status changes. Apply the lightweight variant (conflicts + evidence checks only) for `draft → proposed` if useful.

## Step 4: Run the Transition

Call `transition_status` with `id: "<doc-id>", to_status: "<target-status>", execute: false` (dry-run).

Optional parameters: `succeeded_by: "<id>"` or `succeeded_by: ["<id>", "<id>"]` — the successor(s), required when transitioning to `superseded`. A single ID may be passed bare; it is stored as a one-element array. The successors are recorded on the **old** document, appended to any already there. Also `no_changelog: true` (skip changelog append).

Review the preview. On approval, re-call with `execute: true`.

The tool handles: frontmatter `status`/`date`, the successor field, file move to `<status>/` subfolder, deprecation notice, changelog append.

**Then write the banner properly.** The tool inserts a bare `> ⚠️ **Superseded by <ID>**` line, which records that a successor exists and not how much it took. Replace it with the banner form for the pattern — [status-transitions.md](../lifecycle/status-transitions.md) § Retiring a Document carries the forms, and the rule that nothing is ever written on the successor.

## Step 5: Scan for Stale References (archive/supersede only)

Run [reference-hygiene.md](../lifecycle/reference-hygiene.md). A retirement leaves a successor, so most
matches are repointed rather than removed, and the succession chain itself is exempt.

## Step 6: Partial Supersession (no status change)

When a newer document overtakes only part of an older one, the older document **stays live**. There is no tool path for this — edit the frontmatter directly:

1. Add the successor to the older document's top-level `succeeded_by` array. Leave `status: accepted` (or `documented`) as it is.
2. Add a body banner naming **which part** the successor now owns and which part this document still governs.

See § Retiring a Document → *Not a retirement* for why the live status is what makes it partial.

## Step 7: Handle RFC Resolution (structured manual workflow)

The transition tool doesn't handle RFC updates. When an accepted ADR settles an RFC:

1. Read the RFC and the resolving ADR in full.
2. Update the ADR: add `resolves: ["RFC-{PREFIX}-NNNN"]` (top-level), and make sure the Decision section reflects the question it settled.
3. Update the RFC: `status: resolved`, `succeeded_by: ["ADR-{PREFIX}-NNNN"]` (top-level), and the
   *Absorbed into* banner — the form is in [status-transitions.md](../lifecycle/status-transitions.md)
   § Retiring a Document.
4. Re-run xref validation (call `validate` with `target: "xrefs"`).

Present this as a small transition plan before applying:

| File          | Change                                                 |
| ------------- | ------------------------------------------------------ |
| RFC-PROJ-NNNN | status open → resolved; add `succeeded_by`; add notice |
| ADR-PROJ-NNNN | add `resolves`                                         |

If the ADR only partially addresses the RFC, do **not** resolve it fully — update the RFC body instead and keep it open.

## Step 8: Finalize

Shared rules: call `validate` with `target: "xrefs"`, then `validate` with `target: "source"`. Changelog is auto-appended.

Done when both calls return zero errors.

## Removal

👤 **Deletion is not a transition — nothing survives it, and `git revert` does not reach a file removed outside version control.** There is no tool path; every step is by hand, behind a human confirmation.

### R1. Confirm

1. Display the document's frontmatter summary (ID, title, status).
2. Require a reason: `created-in-error` | `duplicate` | `test-artifact` | `other` (explain). A reason that is not one of these is usually an archive.
3. Run the scan in [reference-hygiene.md](../lifecycle/reference-hygiene.md) § Step 1 and show what points at this document. **Inbound references are an argument against deleting**: something relies on it, and archiving keeps the ID resolvable. Go back to Step 1 where anything cites it.
4. Confirm the deletion against that list.

### R2. Clean up references

Work through [reference-hygiene.md](../lifecycle/reference-hygiene.md) from the scan you already have — classify each reference, build the fix plan, apply it.

One rule is specific to removal: a deletion leaves no successor, so nothing can be repointed. Remove the ID from `links` and from any `succeeded_by` / `resolves` / `refined_by` array, and from the body. A dangling ID in a structural field is an error, not a warning.

| Type | What to clean first |
| ---- | ------------------- |
| ADR  | Any document citing it in `links` |
| RFC  | The `resolves` array of any ADR that settled it |
| EVID | The `links` of every ADR/RFC that cites it |

### R3. Delete and finalize

1. Delete the file.
2. Append a removal entry to the initiative's `changelog.md` by hand — no tool does it on this path.
3. Call `validate` with `target: "xrefs"` to confirm nothing dangles.
4. Call `rebuild_graph`.

## Returns

| Field | Value |
| --- | --- |
| Document | the ID, and the path it now sits at — or the path it occupied, on the removal path |
| Exit | status transition (old → new) / partial supersession / RFC resolution / removal |
| Reason | on removal only: `created-in-error` / `duplicate` / `test-artifact` / other, as confirmed |
| Challenge gate | on ADR `proposed → accepted`, the verdict recorded and where |
| Side effects | link fields written, banner text added, references repointed or removed |
| Validation | `validate` result for `xrefs` and `source` |

## Quick Reference

| Action              | Tool Call                                                                                              | Extra Steps                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Accept ADR          | `transition_status` with `id: "ADR-PROJ-0019", to_status: "accepted"`                                   | **Challenge gate first** (Step 3)           |
| Supersede ADR       | `transition_status` with `id: "ADR-PROJ-0014", to_status: "superseded", succeeded_by: "ADR-PROJ-0050"`  | Write the banner scope, scan refs           |
| Partially supersede | Manual frontmatter edit — add `succeeded_by`, keep the status                                           | Banner states which part moved (Step 6)     |
| Archive ADR         | `transition_status` with `id: "ADR-OPS-0003", to_status: "archived"`                                    | Scan refs                                   |
| Block ADR           | `transition_status` with `id: "ADR-PROJ-0046", to_status: "blocked"`                                    | Document blocker in body                    |
| Unblock ADR         | `transition_status` with `id: "ADR-PROJ-0046", to_status: "accepted"`                                   | Remove blocker note                         |
| Resolve RFC         | Manual frontmatter edit                                                                                | RFC `succeeded_by` + ADR `resolves`, notice |
| **Delete**          | **None — by hand**                                                                                      | § Removal, behind a human confirmation      |
