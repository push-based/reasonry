# Candidate test

This test turns "these documents feel like they belong together" into a check that a reader can run
and a person can audit. The rule is **name the artifact, don't judge the case**: a candidate
qualifies on a shared thing you can point at, never on a sense of relatedness. The graph-gaps brief
([brief-graph-gaps.md](./brief-graph-gaps.md)) applies the test, and the skill doesn't judge each
candidate again.

## Terms

- **Live.** A status whose `live` flag is `true` in `get_config`. Every count in this test counts
  live documents only.
- **Cited-ID set.** The IDs a document cites: its `links`, `succeeded_by`, `resolves`, and
  `refined_by` fields, plus every ID written in its body.
- **Community.** A cluster from `query_graph` with `command: clusters`. The output has no community
  ID, so identify a community by its member set. Use a community as an artifact only when the
  output's `trustworthy` flag is `true`.

**Body-text similarity is not a signal.** Documents that discuss one subject in prose, with no shared
cited ID, no shared alias, no trustworthy community, and no unresolved term, are not a candidate.
Drop them; silently is fine. Admitting "reads like one topic" returns a long list of weak candidates,
and a long list is one the person stops reading or approves in bulk. Bulk approval is how `links`
stops meaning that a person decided two documents belong together.

## Missing documents

A cluster is a candidate only if all of these hold:

1. All members sit in one initiative.
2. At least one signal fired.
3. The implied document doesn't exist. `find_references` on the members and `search` on the thesis
   return no governing decision or open question for a `decision` or `question` candidate, and no
   aggregating context document, report, or wiki page for a `context` or `report` candidate. Record
   the check in `why_missing`.
4. The cluster neither contradicts nor repeats itself (see the "Route out" section).

The member count weights the score and never disqualifies a candidate: 2 members, or 1 document
that states the gap, still qualify.

### Signals

The following table lists the signals, strongest first. Record every signal that fires.

| Signal | The artifact | How you find it | Default type |
| --- | --- | --- | --- |
| `stated-gap` | A live document says that no decision covers a subject, such as "no decision covers X" or "X is still undecided" | Grep the live bodies for such statements and quote the line. The members are the stating documents and the documents on that subject. A quoted statement is an artifact, not text similarity | `decision`, or `question` when the text says the options are still open |
| `evidence-cluster` | A cluster of live evidence documents with no live decision, whose evidence documents assert one approach, technique, or constraint | `query_graph` with `command: clusters`, `type: evidence`, `without_type: decision`, and `initiative`. It returns clusters of 2 or more live evidence documents with no live decision. Read the evidence documents and judge whether they share one approach | `decision` |
| `hub-less-cluster` | A trustworthy community whose highest-ranked member is not a decision or open question | `query_graph` `clusters` and `centrality`, both with `initiative` | `decision` for an evidence document hub, `question` for open work |
| `bridge-gap` | A cited ID or alias in the member sets of two communities with at most one edge between them | Intersect the communities' cited-ID sets; count edges with `find_references` | `context` or `report` |
| `orphan-set` | A cited ID or alias shared by 3 or more orphans | `query_graph` `orphans` with `initiative`, then intersect. Drop an orphan with its own link fields set: a forward-linked leaf, not a stranded document | `report` or `context` |
| `phantom-term` | A quoted or title-cased multi-word term in 3 or more decision or open question bodies that no document title or ID names | Grep the bodies; `search` the term; confirm no hit's title or ID names it | `context` |

Don't build evidence clusters by hand: the cluster query is deterministic, and a hand-built cluster
isn't. If the query reports `trustworthy: false`, a cluster still counts only when its evidence
documents also share a cited ID or an `aliases` entry. Record which, and give no `trustworthy`
component.

For `phantom-term`, `find_references` has no input. A `search` on the term with no title or ID match
is the verified absence.

### Type

Each signal names a default type, and the members decide:

| Type | When | Becomes, after the person approves |
| --- | --- | --- |
| `decision` | Evidence or a community with no decision over it | A decision in `draft`, through `maintain-source` |
| `question` | Open work with no question that holds it | An open question in `open`, through `maintain-source` |
| `context` | A concept both sides assume, or a join between clusters | A page candidate for `maintain-knowledge` generate § One page |
| `report` | A narrative that spans the members, not a decision | A page candidate for `maintain-knowledge` generate § One page |

If the person wants to research a candidate first, the caller hands it to `research-topic` with the
`members` list as the starting set. Hand over the members, not only the thesis: given a thesis alone,
the receiving skill rebuilds the cluster from `search` and lands on different members.

### Confidence

The score is additive, and you echo every component so the person can reject one term and keep the
rest:

```text
confidence = 0.35 * signals_fired / 6
           + 0.25 * min(member_count, 6) / 6
           + 0.20 * (1 if a trustworthy community backs the member set, else 0)
           + 0.20 * (1 if find_references and search verified the absence, else 0)
```

`phantom-term` as the only signal caps the score at 0.34: a recurring phrase is a hint, not a
reference. Bands are `high` from 0.60, `medium` from 0.35, and `low` below that. Rank by
confidence, keep the top ten per initiative, and report the count dropped.

## Missing links

A pair is a candidate only if all of these hold:

1. The pair isn't already linked in either direction.
2. At least one signal fired.
3. The two documents complement each other and don't compete (see the "Route out" section).

Pairs inside one initiative and pairs across two both qualify. The cross-initiative search runs only
when the pass covers 2 or more initiatives. Its reason: each initiative's authored links stop at its
boundary, so every cluster, rank, and impact walk ends there too.

### Signals

The following table lists the link signals, strongest first:

| Signal | The artifact | How you find it |
| --- | --- | --- |
| `shared-id` | Both documents cite the same third document | Intersect their cited-ID sets; a nonempty intersection is the artifact |
| `cluster` | Both documents are members of one trustworthy community | `query_graph` `clusters`. Across initiatives, keep communities whose members span two initiatives. Inside one initiative, `cluster` counts only next to another signal: a community's members are joined through it already |
| `alias` | Both documents match the same `aliases` term | `search` the term and keep hits on both documents. A hint of a shared subject, not proof of a shared reference |

### Strength and cap

| Strength | When |
| --- | --- |
| `high` | 2 or more signals |
| `medium` | `shared-id` alone, or `cluster` alone |
| `low` | `alias` alone |

No document carries more than five link proposals from one pass. Rank by strength, keep the top
five, and report the count dropped.

### The link a candidate becomes

A proposal is one ID added to the `links` list of one document, with no link type and no reason on
the edge. Don't propose both directions: `find_references` derives the reverse. The rationale, which
signal fired and the evidence, lives in the proposal for the person, never on the edge.

## Route out

A shared artifact doesn't make a gap by itself. Two readings take precedence and go to `route_out`,
never to the proposals:

- **Contradiction.** The cluster or pair holds a pair from `query_graph contradictions`, or two live
  members whose claims on the shared subject are mutually exclusive. A competing pair is a
  supersession question, not a missing edge, and linking it plants an edge that says "these agree"
  over two decisions that don't.
- **Redundancy.** The members read as duplicates, or as one decision spread across several
  documents. They need consolidation, not a new document.

When unsure, route out. A wrongly routed candidate costs one group read. A wrongly proposed one sends
the person to write over a conflict or to approve a competing link.

## Precision before recall

A wrong candidate that gets approved costs more than a real gap you missed: a missed edge or document
is the state the corpus already lives with. Don't loosen a signal to find more.

The score is advisory. It orders the list for reading and never approves anything. Nothing tunes a
weight or a threshold to make a pass look better.

## Verification

Before the proposals reach the person, the caller checks one sampled proposal of each kind:

| Claim | Check | Doesn't prove |
| --- | --- | --- |
| The artifact exists | Open the members and find the ID, alias, community, or term | That the members jointly make the thesis: the person judges that |
| The document is absent | Run `find_references` on one member and `search` on the thesis | Absence under another wording of the thesis |
| The score is right | Recompute it from `components` | That the weights are right: they're advisory |

If a check fails, discard all the proposals of that kind and report why. Don't keep the rows that
still look fine: a failed sample means the method drifted, and the other rows share its evidence.

## Worked examples

- **Missing decision, one signal.** The cluster query returns `EVID-PROJ-0012`, `EVID-PROJ-0019`,
  and `EVID-PROJ-0023`, `trustworthy: true`. All three assert a review gate before merge, with the
  threshold unsettled. `find_references` on each returns only the other evidence documents, and
  `search("review gate threshold")` returns no decision. Score: 0.058 + 0.125 + 0.20 + 0.20 = 0.583,
  `medium`, type `decision`.
- **Missing decision, two signals.** The same evidence documents and two context documents form a
  trustworthy community whose top-ranked member is `EVID-PROJ-0004`, so `hub-less-cluster` fires
  too. Five members: 0.117 + 0.208 + 0.20 + 0.20 = 0.725, `high`.
- **Missing decision, stated.** A plan says "no decision covers the rollback window yet", and one
  evidence document measures it. No cluster holds them, and `search("rollback window")` returns no
  decision. `stated-gap` fires with 2 members: 0.058 + 0.083 + 0 + 0.20 = 0.341, `low`, type
  `decision`. The band ranks it low, and it stays a candidate.
- **Governed, dropped.** Three evidence documents share an alias, and `find_references` shows
  `DEC-PROJ-0009` cites all three. The document exists, so there is no candidate.
- **Text only, dropped.** Four onboarding documents read alike but share no cited ID, alias,
  community, or term.
- **Missing link.** `DEC-PROJ-0005` (initiative `my-initiative`) and `Q-OPS-0001` (initiative
  `other-initiative`) both cite `EVID-PROJ-0002` in prose, and neither links the other: `shared-id`,
  `medium`. If they also share a trustworthy community, two signals make it `high`.
- **Route out.** Two live decisions in different initiatives cite the same evidence document and
  prescribe incompatible review-gate thresholds for the same flow. The shared ID makes them a pair,
  and the clash sends them to `route_out`.
