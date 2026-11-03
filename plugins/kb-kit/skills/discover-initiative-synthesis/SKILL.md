---
name: discover-initiative-synthesis
description: "Scan one initiative for the documents its existing corpus implies but never wrote, and present them as a ranked, evidenced candidate list for a human to pick from. Finds clusters joined by a concrete artifact — a shared cited ID, a shared alias, a trustworthy graph community, a recurring undefined term — that lack a governing or aggregating document; routes contradictory or redundant clusters out; hands each pick to research-topic or author-output-document. Use when: an initiative's documents feel connected but no aggregate captures it, after a large intake batch, or when asking 'what should we write next from what we already have'. NOT FOR: links across initiatives (scan-cross-initiative-links); consolidating redundant or conflicting documents (maintain-source consolidate); writing the document itself."
argument-hint: "One initiative slug; optional signals / status_scope narrowing"
---

# Discover initiative synthesis

**Intent:** intake lands evidence and context faster than anyone decides over them, so a corpus
holds claims no single document states. The wiki groups what exists; this skill finds what the
grouping implies and puts it in front of a human as a question, not a task.

**Required outcome:** one ranked, evidenced candidate list has been shown to the human, every
routed-out cluster has reached its auditor, every picked candidate has been handed to the skill that
writes documents, and one sweep entry sits in the initiative's changelog. No document, link, or
edge was written by this skill.

## Entry

| Condition | If missing |
|---|---|
| Exactly one initiative slug | Two or more is `scan-cross-initiative-links`. Stop and say so. |
| `query_graph(command: "status")` reports `fresh: true` | `rebuild_graph` (no parameters) before dispatch. Three of the five signals read communities and orphans from `graph.json`. |

## Constraints and known traps

- **Propose only.** This skill never scaffolds a document, never writes a link, and never decides
  which candidate is worth writing. A pick starts the writing path in another skill; it does not
  shortcut it. Members that should link to the new document get that link when the document is created.
- **The bar is owned by the reference.** A candidate needs a concrete shared artifact plus a verified
  absence. The five signals, the exclusions, the route-out rule, and the confidence formula are
  [candidate-test.md](./references/candidate-test.md). The scanner enforces it; this skill does not
  re-judge a cluster.
- **Cap 10** proposals per sweep, ranked by confidence. The scanner drops the rest and reports the count.
- **A routed-out cluster never becomes a candidate.** Contradiction and redundancy are consolidation
  work, not synthesis.
- **Known trap — the salvaged sweep.** When the spot-check fails, keeping the proposals that still
  look fine feels efficient. It hides that the scanner's method drifted, and the human then reviews
  a list whose evidence is untrustworthy. A failed spot-check discards the sweep whole.
- **Known trap — pick all.** A batch invites bulk approval. Each candidate claims the corpus is
  missing something, and only the human knows whether the missing thing is wanted. Never pre-select.
- **Known trap — the re-derived cluster.** The receiving skill, given only a thesis, rebuilds the
  cluster from search and lands on different members. Hand it the `members` list as its material set.
- **No precision gate.** There is no gold set. A wrong candidate costs one rejected row, so the
  spot-check is the whole gate.

## Reason about

Determine:

- **What a mostly-`route_out` sweep says.** Few proposals and many routed clusters mean the
  initiative's gap is unresolved conflict or fragmentation, not missing synthesis. Report that
  finding plainly instead of treating an empty list as failure.

## Bindings — before the pick

### Dispatch the scanner

> Dispatch the `initiative-synthesis-scanner` sub-agent with `initiative: <slug>` (and
> `status_scope` / `signals` if narrowed). It returns `proposals` — clusters that pass the candidate
> test, capped at ten, each typed, with a one-line thesis, its shared artifact as evidence, the
> absence check it ran, and a confidence score with components — and `route_out` — clusters that
> contradict or duplicate. It writes nothing.

### Spot-check one proposal

Before the list reaches the human: open one sampled proposal's members, confirm the shared ID,
alias, community or term is real, then run `find_references` on one member and `search` the
thesis yourself and confirm the `why_missing` line reproduces. Failure discards the sweep (see the
salvaged-sweep trap).

### Route out

For each `route_out` entry, before the pick, so a routed cluster never appears as a candidate:

> Dispatch `corpus-contradiction-auditor` (`mode: ids`, the members) when the reason is a
> contradiction, or `corpus-redundancy-scanner` (the ID set) when the reason is redundancy. A
> confirmed finding is `maintain-source consolidate` work, or `report_issue` as the tension backlog.
> Record it in the sweep summary so a routed cluster is never silently dropped.

### Present

One ranked table, one row per surviving candidate: type, thesis, members, signals fired,
confidence with its four components, and the `why_missing` line.

## 👤 Pick

Present or disclose:

- Every surviving candidate, with its evidence and absence check.
- Every routed-out cluster and where it went.
- Whether the spot-check passed, and which proposal was sampled.

The human picks, rejects, or defers **per candidate**. **Blocks:** no hand-off happens without an
explicit pick on that row.

## Bindings — after the pick

### Hand off, per pick

Route by `candidate_type`. This skill drafts nothing.

| Type | Hand to | With |
| --- | --- | --- |
| `adr`, `rfc` | `research-topic` | `"<slug>: <thesis restated as a decision question>"` plus the members as the starting inventory — its Phase 1 gate re-frames and bounds it, and its Phase 7 output is what `maintain-source create` consumes |
| `context` | `maintain-source create` (Path B, type `context`) or `author-output-document` | the members as the material set and the thesis as the working title |
| `report` | `author-output-document` | the members as the source set and the thesis as the brief |

### Record

Append one entry to `source/initiatives/<slug>/changelog.md`, always: after a sweep with no picks
and after a sweep discarded at the spot-check.

```
- YYYY-MM-DD — **Synthesis sweep.** <slug>; proposed N / picked N / routed-out N; <applied | discarded at spot-check>. Handed off: <ID set → skill; ...>. Routed out: <ID set → auditor; ...>. Graph <fresh | rebuilt>.
```

## Evidence to record

- Proposed / picked / routed-out counts, spot-check result, graph freshness → the changelog entry.
- Each routed-out cluster and its handler → the changelog entry.
- Each hand-off: member IDs and receiving skill → the changelog entry. Provenance lives here, never
  in the documents later written; a document born from a sweep is an ordinary document.

## Verification

| Claim | Verified by | Does not prove |
| --- | --- | --- |
| The proposals' evidence is real and the absence checks reproduce | The spot-check: one sampled proposal opened, `find_references` and `search` re-run by hand | The other rows. One sample catches method drift, not a single bad row. |
| No routed cluster reached the human as a candidate | The `route_out` set was dispatched before the pick and appears in the changelog entry | That the auditor confirmed the conflict; that is the auditor's finding. |
| Nothing was written by this skill | `git status` shows only `changelog.md` changed under `source/` | Edits made later by the receiving skills. |
| The sweep is recorded | `grep "Synthesis sweep" source/initiatives/<slug>/changelog.md` returns today's entry | That the counts are right; the human read them at the pick. |

## Completion

This skill is complete when:

- [ ] The ranked table was shown and every row carries an explicit pick, reject, or defer.
- [ ] Every `route_out` entry was dispatched to its auditor.
- [ ] Every picked row was handed to its receiving skill with the `members` list.
- [ ] The changelog entry exists, including for an empty or discarded sweep.
