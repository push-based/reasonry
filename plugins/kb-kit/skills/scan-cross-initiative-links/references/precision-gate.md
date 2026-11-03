# Precision gate — the gold set and the 70% bar

A stated precision bar is a **precondition to build**, not an output of the run: a scanner whose
proposals are right less than most of the time floods `links` with weak edges the moment a human
bulk-approves, and that degrades every graph query. This file is the named artifact — the "name the
artifact, do not judge the case" rule — that turns "≥70%" from a wish into a check.

## The gold set

A **gold set** is a labelled list of candidate cross-initiative pairs for one deployment. Each entry is
a pair the scanner could plausibly surface, with a human verdict:

```yaml
- a: ADR-PROJ-0005
  b: RFC-OPS-0001
  label: appropriate        # appropriate | inappropriate
  note: "both cite EVID-PROJ-0002; complementary"
```

`appropriate` means: a human, reading both, agrees the link belongs by the candidate test — a real
shared artifact, complementary not competing. `inappropriate` covers the two failure modes the test
must reject: **text-similar with no artifact**, and **competing accepted pairs that should route out**.
A gold set with no `inappropriate` rows measures nothing — it cannot catch a scanner that over-proposes.

### Building it (per deployment, once, then refresh)

The gold set is **not shipped in the template.** This template is initiative-agnostic; a gold set is
made of one deployment's real IDs. Each deployment builds its own before enabling the skill:

1. Draw ~40 candidate pairs across the deployment's initiative boundaries — include obvious links,
   obvious non-links, near-misses (text-similar, no artifact), and known conflicting pairs.
2. Have a human label each `appropriate` / `inappropriate` against [candidate-test.md](./candidate-test.md).
3. Keep a healthy fraction `inappropriate` (aim ~40%), so precision is a real test and not a set the
   scanner passes by proposing everything.
4. Store it with the deployment (e.g. `source/.gold/cross-initiative-links.yaml`), version it, and
   record the build date. Refresh it when the corpus shifts materially or after a merge adds initiatives.

## The measurement

Run the scanner over the gold set's documents. Then, counting only pairs the scanner **proposed**
(its `route_out` and its silent drops are not proposals):

```
precision = (proposed pairs labelled `appropriate`) / (all proposed pairs)
```

This is precision, deliberately — the cost the bar guards against is a bad edge written, i.e. a false
positive. Recall (real links the scanner missed) is a softer failure: a missed edge is the status quo
the corpus already lives with. Do not trade precision down to chase recall.

## The two gates

- **Ship gate.** The skill is enabled in a deployment only when a fresh gold-set run scores
  **precision ≥ 70%**. Below it, the scanner is not ready for that corpus — tighten signals or fix the
  scanner; do **not** lower the bar to pass. Re-run after any scanner change.
- **Per-sweep gate.** Every live sweep re-samples. Take **K = min(20, all proposals)** of the sweep's
  proposals, have a human label them against the same test, and compute precision on the sample. **Below
  70% → discard the entire sweep** and report the score; never present a hand-filtered subset. A
  below-bar sample says the corpus or the signals drifted since the gold set was built — the fix is to
  refresh the gold set and re-qualify, not to keep the good-looking rows.

## Advisory only — measure, never optimize

This gate **measures and informs a human go/no-go; it never becomes a target the skill tunes itself
against.** Nothing here auto-adjusts a threshold, re-weights a signal to lift the score, or re-runs to
beat the bar. Doing so would optimize the scanner to the gold set and mean nothing about the corpus. The
number is a gate a person reads, not a loss a machine minimizes.

## Defaults, and what a deployment may set

| Knob | Default | Notes |
| --- | --- | --- |
| Precision bar | 70% | The settled decision. Raising it is a stricter deployment's call; lowering it re-opens the decision. |
| Gold-set size | ~40 pairs | Enough to estimate precision and be hand-checkable. |
| `inappropriate` share | ~40% | Below this the set cannot catch over-proposing. |
| Per-sweep sample `K` | min(20, all proposals) | Small enough to hand-label each sweep, large enough to be a real sample. |
