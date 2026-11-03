# Candidate test

**Intent:** turn "these documents feel like they belong together" into a check a scanner can run
and a human can audit. The rule is **name the artifact, do not judge the case**: a cluster qualifies
on a shared thing you can point at plus a verified absence, never on a reader's sense of relatedness.

**Required outcome:** every proposal the caller receives names its artifact, its absence check, its
implied document type, and a confidence with echoed components; every cluster that fails the test
was dropped or routed, never proposed.

## Called from

- **`initiative-synthesis-scanner` (method steps 3–6).** Applies the signals, the absence check, the
  route-out screen, and the formula. Owns the method; this file owns the definitions.
- **`discover-initiative-synthesis` (spot-check).** Re-runs one proposal's artifact and absence check
  by hand. Owns the gate; does not re-judge the rest.

## Constraints and known traps

### Candidacy

A cluster is a candidate only if **all** hold:

1. **All members sit in one initiative.** Cross-boundary clusters are `scan-cross-initiative-links` territory.
2. **At least one signal fired** (the five in Bindings).
3. **The implied document does not exist.** `find_references` on the members and `search` on the
   thesis returned no governing ADR/RFC (for a decision-shaped candidate) and no aggregating
   context/report (for a narrative one). The check is recorded in `why_missing`.
4. **The cluster is neither contradictory nor redundant** (Route-out).

- **Constraint — body-text similarity is not a signal.** Documents that discuss one subject in
  prose, with no shared cited ID, no shared alias, no trustworthy community and no unresolved term,
  are dropped. Silently is fine.
- **Known trap — the long list.** Admitting "reads like one topic" returns a long, low-precision
  list, and a long list is one the human stops reading. The exclusion is what keeps a row worth a minute.
  *Example:* four onboarding-flavoured documents read alike but share no cited ID, alias, community or
  term → dropped.
- **Known trap — the governed cluster.** A strong artifact with a document already over it.
  *Example:* three EVIDs share an alias, and `find_references` shows accepted `ADR-PROJ-0009` cites
  all three → dropped; the scanner's `notes` may mention it as healthy.

### Route-out

A shared artifact is not automatically a gap. Two readings take precedence and go to `route_out`,
never to `proposals`:

- **Contradiction.** The cluster contains a pair from `query_graph contradictions`, or two accepted
  members whose claims on the shared subject are mutually exclusive. Handler: `corpus-contradiction-auditor`.
  *Example:* five EVIDs share a cited ID, but two accepted ADRs among their neighbours prescribe
  incompatible thresholds for the same flow → routed, not proposed.
- **Redundancy.** The members read as duplicates, or as one decision fragmented across several
  documents. Handler: `corpus-redundancy-scanner`.

### Scoring

- **Constraint — advisory score.** It orders the list for reading. It never auto-approves, and
  nothing tunes the weights to make a sweep look better.
- **Known trap — the wrong live status.** `accepted` is terminal for ADRs and RFCs; evidence and
  context land on `documented` or `active`. A `status_scope` of `accepted` alone excludes every EVID
  and silently empties `evidence-cluster` and `orphan-set`. The scanner's default includes all three.

## Reason about

Determine:

- **Route out or propose, when unsure.** Route out. A wrongly-routed cluster costs one auditor
  call; a wrongly-proposed one sends a human to synthesize over a conflict.
- **The implied type.** Each signal names a default (in Bindings); the members decide. Evidence
  without a decision is `adr`; open work is `rfc`; a concept both sides assume is `context`; a
  narrative that spans members is `report`.

## Bindings

### The five signals

Strongest first. Record every signal that fires; each one adds to the score.

| Signal | Artifact | Detection | Guard | Default type |
| --- | --- | --- | --- | --- |
| `evidence-cluster` | A cited ID or frontmatter `aliases` entry shared by ≥3 live EVIDs, with no accepted ADR/RFC among their 1-hop neighbours | Read the EVIDs; intersect cited-ID sets and `aliases`; `find_references` on each member | — | `adr` |
| `hub-less-cluster` | A `query_graph clusters` community (with `initiative`) whose highest-`centrality` member is not an ADR or RFC | `clusters` + `centrality`, both with `initiative` | Use communities only when `trustworthy` is true. The output has no community id; identify one by its member set | `adr` (EVID hub), `rfc` (open work) |
| `bridge-gap` | A cited ID or alias in the member sets of two communities with ≤1 edge between them | `clusters` + cross-community cited-ID intersection; edge count via `find_references` | — | `context` or `report` |
| `orphan-set` | A cited ID or alias shared by ≥3 `orphans` (with `initiative`) | `orphans` + intersect | Drop an orphan whose own link fields are non-empty: a forward-linked leaf under the no-reverse-churn convention, not a stranded document | `report` or `context` |
| `phantom-term` | A quoted or title-cased multi-word term in ≥3 ADR/RFC bodies that `search` resolves to no titled document | `Grep` bodies; `search` the term; confirm no hit's title or ID names it | Weakest signal; alone → `low` | `context` |

The cited-ID set of a document = frontmatter link fields (`links`, `succeeded_by`, `resolves`,
`refined_by`, `partially_superseded_by`) **plus** IDs written in body prose. `evidence-cluster` is
the rule already applied by hand: several same-claim EVIDs, no contradiction, no governing ADR = an
ADR candidate.

### Confidence

Additive, with every component echoed so a human can reject one term and keep the rest:

```
confidence = 0.35 * signals_fired / 5
           + 0.25 * min(member_count, 6) / 6
           + 0.20 * (1 if a trustworthy community backs the member set, else 0)
           + 0.20 * (1 if absence was verified via find_references AND search, else 0)
```

For `phantom-term` the artifact is a phrase, not an ID, so `find_references` has no input: `search`
on the term with no title or ID match is the verified absence and earns the full `absence` component.

`phantom-term` as the only signal caps the score at 0.34, so it lands in `low` whatever the member
count or community says; a recurring phrase is a hint, not a reference.

Bands: `high` ≥ 0.60, `medium` ≥ 0.35, else `low`. Rank by confidence, keep the top `cap` (default
ten), report the count dropped.

*Example (one signal):* `EVID-PROJ-0012`, `-0019`, `-0023` all cite `EVID-PROJ-0004` and share the
alias `review gate`. `find_references` on each returns only the other EVIDs and a wiki page;
`search("review gate threshold")` returns no ADR. One signal, three members, no community, absence
verified → 0.07 + 0.125 + 0 + 0.20 = 0.395, `medium`, type `adr`. Thesis: "a review gate is required
before merge, threshold unsettled".

*Example (two signals):* the same three EVIDs plus two context docs form a trustworthy community
whose top-PageRank member is `EVID-PROJ-0004`. Two signals, five members, trustworthy, absence
verified → 0.14 + 0.21 + 0.20 + 0.20 = 0.75, `high`.

## Evidence to record

Destinations are the scanner's envelope fields:

- The artifact (shared IDs, aliases, community member set, or the term with a quote) → `evidence`.
- The absence check actually run, tool by tool → `why_missing`.
- The implied type → `candidate_type`; the score → `confidence`; the four formula terms → `components`.
- Clusters dropped as governed or routed → `notes` and `route_out`.

## Verification

| Claim | Verified by | Does not prove |
| --- | --- | --- |
| The artifact exists | The caller opens the members and finds the ID, alias, community, or term | That the members jointly make the thesis; that is the human's reading at the pick. |
| The implied document is absent | The caller re-runs `find_references` on one member and `search` on the thesis | Absence under a different phrasing of the thesis. |
| The score is reproducible | Recompute the formula from the echoed `components` | That the weights are right; they are advisory by constraint. |
