# Challenge Gate (pre-acceptance adversarial review)

A **mandatory** step before an ADR transitions `proposed → accepted`. Red-team the decision against the corpus's own history *before* it becomes governed, so stale references, reversals, and conflicts are caught at acceptance instead of months later in a bulk audit. Then ask the one question the four searches cannot: can anyone actually **do** what this ADR says? Do not be agreeable — the point is to pressure-test.

> **Scope.** Required for ADR `proposed → accepted`. A lightweight pass (searches 2 and 3 only) is encouraged for `draft → proposed` — the applicability check is deliberately not part of it, because a draft is allowed to be unenforceable. Not required for supersede/archive/block transitions, or for RFC/EVID status changes.

## Run four searches

Use the tools already available; name the exact queries you ran — the verdict requires it, and an unsearched absence is the failure this gate exists to catch.

1. **Reversals** — has this ground been decided differently before, and why did that decision die? `search` the topic plus `list_documents` filtered to the candidate's `topic/*` / `kind/*` tags with `status` in {superseded, rejected, archived}. Read any hit's reversal reason.
2. **Conflicts** — does the candidate contradict or silently narrow a currently-governed decision? `query_graph` the candidate's link neighbourhood, and `list_documents` its tag-siblings with `status: accepted`. Compare normative statements pairwise.
3. **Evidence currency** — does the cited evidence actually support the premises, and is it still current? Check each linked EVID's recency markers / `snapshot_date`; if evidence is scan-derived and looks stale, that is the cue to commission a manual re-derivation before accepting. Flag any EVID that *contradicts* a premise.
4. **Open threads** — is there an open RFC or open report on the same surface that this ADR should resolve or acknowledge? `list_documents` with `doc_type: rfc, status: open` and `doc_type: report, status: open`, filtered by topic.

## Fifth check: can this be applied?

The four searches above are all **cross-document** — they compare the candidate to the rest of the corpus. None of them reads the candidate against itself, and a decision can contradict nothing, cite live evidence, resolve every open thread, and still leave its reader guessing what to actually do.

Dispatch the `document-self-consistency-reader` sub-agent:

> "target: '<path to the ADR>'; doc_kind: source; classes: [applicability]. For each decision point: is there an actor, a time, and a pass condition — or must the reader guess? Where the ADR cites a measurement or an enumeration, does its rule cover every case that measurement produces? Do not fix anything."

This is the only place the reader's opt-in `applicability` class is requested, and the moment of binding is why: an unenforceable draft costs nothing, an unenforceable accepted ADR is a rule the corpus cannot follow and will quietly diverge from.

Handle findings like any other gate result — a rule with no pass condition is normally **proceed with edits** (name the actor and the condition, then transition), not a `hold`. Escalate to `hold` when the gap is a decision you would have to invent to close, since inventing it at transition time is authoring, not accepting.

## Record a verdict

Append to the transition record (the changelog entry; optionally a `## Challenge` section in the ADR body):

```
**Challenge ({date}):**
- Position: <what the ADR commits to, one line>
- Searched: <the actual queries/filters run across the four checks>
- Counter-evidence: <cited doc IDs + the specific conflicting statements,
  or "none found">
- Applicability: <what the read returned — the ungoverned cases found and
  how they were closed, or "each decision point names an actor, a time,
  and a pass condition">
- Verdict: proceed | proceed with edits | hold
```

- **proceed** — no blocking conflict; accept.
- **proceed with edits** — accept after a small fix, usually: add a missing ID to `links`, record a supersession the candidate creates (`succeeded_by` on the older document), or add a sentence acknowledging a tension. Make the edit, then transition.
- **hold** — a genuine unresolved conflict with a governed decision. Do **not** accept; return the ADR to `proposed` (or `draft`) and surface the conflict to owners.

A verdict of "none found" is only valid if the searches were real and are named. An empty or generic challenge ("searched, looks fine") does not satisfy the gate.

## Collateral findings → file a report (do not edit other docs)

If the gate surfaces a problem in a *different* live document (a stale reference, a mis-wired supersession, a contradiction the candidate is not itself introducing), record it rather than fixing it inline as part of this acceptance, so it enters the normal triage lifecycle. This is how the gate doubles as incremental contradiction detection without a separate periodic sweep.

Call `report_issue` with `type: "contradiction"` or `"drift"`, `related_sources` naming the conflicting
IDs, and `description` stating what was expected against what was found. It writes the whole report into
`source/reports/`; it is dry-run until `execute: true`. `mode-review-reports` triages it.

## Honest limitations (know these)

- **Skill-enforced, not code-enforced.** A direct `transition_status(execute: true)` call bypasses this gate. It binds only work that goes through this skill. (If bypass becomes a problem, the check can move into the tool itself.)
- **Quality scales with the searches.** A lazy challenge that searches poorly and writes "none found" is worse than none — it manufactures false confidence. Naming the queries in the verdict is the guard.
