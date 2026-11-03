# Candidate test — what makes a cross-initiative link appropriate

The operable definition of an appropriate cross-initiative link. The rule is **name the artifact, do
not judge the case**: a pair qualifies on a shared thing you can point at, not on a reader's sense that
they feel related. The `cross-initiative-link-scanner` enforces this test; the skill trusts it and does
not re-judge each pair.

## A pair is a candidate only if ALL hold

1. **The two documents sit in different initiatives.** Same-initiative pairs are out of scope — that is
   ordinary link hygiene, owned by create/consolidate in maintain-source.
2. **They are not already linked.** An edge that exists is not a candidate; proposing it is noise.
3. **At least one concrete shared artifact fired** (the three signals below).
4. **They are complementary, not competing** (the conflict route-out below).

## The three admissible signals

Strongest first. Record every signal that fires; a pair backed by two or more ranks above a pair
backed by one.

### `shared-id` — both cite the same third document

The artifact is a document ID that appears in **both** documents' cited-ID sets, where the cited-ID
set = frontmatter link fields (`links`, `succeeded_by`, `resolves`, `refined_by`,
`partially_superseded_by`) **plus** IDs written in body prose. Two documents that both lean on one
evidence doc are arguing over a shared piece of ground, whether or not either knows the other exists.
Detection: read both, intersect the sets, keep a non-empty intersection, record the shared IDs.

### `cluster` — one Louvain community spans the boundary

The artifact is a community id from `query_graph clusters` whose members fall in two in-scope
initiatives. The graph's own community detection already grouped them on edge structure; a
cross-boundary community is a topical join the authored graph failed to record.
**Guard:** use a community only when its `trustworthy` flag is true. An untrustworthy clustering (too
sparse, unstable) is not an artifact — skip it and say the signal did not run.

### `alias` — the same cross-vocabulary alias hits both

The artifact is a shared alias term. Cross-vocabulary aliases are folded into the search index
precisely so a concept named differently in two initiatives still collides. Detection: `search` the
alias term; keep result sets that land in two initiatives; record the term. This is the weakest of the
three — an alias match is a hint of shared subject, not proof of a shared reference — so it ranks last
and, alone, produces a `low`-strength proposal.

## Body-text similarity is NOT a signal

Two documents that discuss the same topic in prose — with no shared cited ID, no shared alias, and no
trustworthy cross-boundary cluster — are **not** a candidate. This exclusion is the load-bearing part
of the definition. A scanner that admitted "reads similar" would return a large, low-precision set, and
bulk-approving that set is exactly how `links` stops meaning *a human decided these belong*. Rejecting
the near-miss is what keeps a proposed link worth a yes. When the scanner finds a topical resemblance
with no artifact behind it, it drops the pair — silently is fine; it is not a finding.

## Conflict route-out

Two documents about the same subject are not automatically a link. If **both are `accepted`** and their
claims on the shared subject look mutually exclusive, the pair is a *supersession* question, not a
missing edge. It goes to `route_out`, never to `proposals`. The skill hands `route_out` to
`corpus-contradiction-auditor`, which confirms the conflict; a confirmed one is `maintain-source
consolidate` work.

Bias when unsure: for a both-accepted pair whose relationship you cannot read as clearly complementary,
**route it out rather than link it.** A wrongly-routed pair costs one auditor call; a wrongly-linked
competing pair plants an edge that says "these agree" over two decisions that do not.

## The link a candidate becomes

Flat and untyped. A proposal is an ID to add to the other document's link list, applied both ways, with
no link type and no reason stored on the edge. The rationale — which signal fired, the evidence — lives
in the proposal envelope for the human and, once approved, in the changelog. Never on the edge.

## Worked examples

- **Link (`shared-id`).** `ADR-PROJ-0005` (my-initiative) and `RFC-OPS-0001` (other-initiative) both
  cite `EVID-PROJ-0002` in prose. Neither links the other. Different initiatives, not linked, one
  concrete artifact, no conflict → propose, strength `medium` (single signal, but the strong one).
- **Link (`shared-id` + `cluster`).** The same pair also co-occurs in one trustworthy Louvain
  community → two signals concurring → strength `high`.
- **Not a candidate (text only).** Two onboarding guides in different initiatives read alike but share
  no cited ID, no alias, no trustworthy cluster → dropped. Resemblance is not an artifact.
- **Route out (conflict).** Two `accepted` ADRs, one initiative each, both prescribing a review gate
  for the same flow but with incompatible thresholds, joined by a shared cited EVID → the shared
  artifact makes them a pair, but the mutually-exclusive claim sends them to `route_out`, not `proposals`.
