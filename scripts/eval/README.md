# Eval harnesses

Two **offline, advisory** diagnostics. Neither is wired into authoring, validation, or
CI, for the same reason in both cases: a watched quality metric pulls the thing being
measured toward the metric.

- **Retrieval recall** (below) — does `search()` return the document a query should find?
- **[Self-consistency reader](#self-consistency-reader-eval-rfc-ki-0022)** — does the
  `document-self-consistency-reader` sub-agent find planted defects, and does it leave
  deliberately held tensions alone?

## Retrieval recall harness (RFC-KI-0007, Option B)

A diagnostic that measures how well `search()` retrieves the
documents a query should return. It computes **recall@k** and **MRR** over a
hand-curated gold set of `query → expected-doc` pairs.

## Run it

The following command runs the gold set `evals/fixtures/recall-gold-set.json` against
`evals/workspace/`, with k = 10 unless you pass another value:

```bash
pnpm eval [k]
```

The gold set lives outside the workspace, beside the answer key, so that no agent in an eval
run reads it. To measure another workspace, run `scripts/eval/run-recall.ts` from that
workspace with your own gold set as the first argument.

It reads the workspace's `search()` output and prints a per-query breakdown plus
aggregate recall@k and MRR. It **mutates nothing**.

## Gold-set format

A JSON array of cases:

```json
[
  { "query": "single sign on", "expected": ["ADR-PROJ-0050"], "initiative": "my-initiative" },
  { "query": "owner validated ledger", "expected": ["ADR-PROJ-0060"], "provenance": "provenance/first-party" }
]
```

- `query` (required) — what a consumer would type.
- `expected` (required) — ids that should appear in the top-k.
- `initiative` / `docType` / `provenance` (optional) — native filters passed to `search()`.
- `k` (optional) — per-case cutoff override; otherwise the CLI's `k` (default 10).

Deployments supply **their own** gold set drawn from their corpus and, where available,
from real zero-hit queries.

## Why it stays private and advisory

A retrieval metric that is watched during authoring pulls authoring toward the metric
(the EVID-KI-0014 Goodhart precedent). So the harness is **never** wired into scaffold,
validate, wiki generation, or CI gating. Its jobs are narrow:

1. **Baseline** current recall.
2. **Measure** whether a change — e.g. `aliases` (RFC-KI-0007) — actually moves recall.
3. **Gate escalation:** any move to semantic/vector search (RFC-KI-0007 Option C, which
   would supersede ADR-KI-0005) must first show a demonstrated, aliasing-resistant miss
   here and clear the ADR-KI-0010 challenge gate.

---

## Self-consistency reader eval (RFC-KI-0022)

The `document-self-consistency-reader` runs on every create and every wiki page write,
and nothing has ever measured it. `EVID-KI-0029` records 43 defects across nine passes
and states plainly what those numbers cannot support:

| Gap it names | Why the live replay could not close it |
| ------------ | -------------------------------------- |
| No baseline | "43 defects" has nothing to be compared against |
| Model tier untested (its OQ1) | One tier ran throughout |
| Briefing untested | Every dispatch was richly briefed; the **bare** dispatch the skills shipped was never run |
| Held-tension false positives unmeasured | A live corpus offers no labelled controls |

All four have the same root cause: **no known-defective input with an answer key.**
`fixtures/` plus `consistency-gold-set.json` is one.

### Run it

A sub-agent cannot be invoked from a node process, so the CLI prints the dispatches and
scores the envelopes handed back. The operator controls the tier and the brief, which
are exactly the two variables under comparison.

```bash
pnpm run eval:consistency dispatches --arm bare
```

Run each printed dispatch **in a fresh context**, collect the envelopes into a JSON array
in the same order, then:

```bash
pnpm run eval:consistency score envelopes-bare.json --arm bare
```

Repeat with `--arm named`, then compare the two:

```bash
pnpm run eval:consistency compare envelopes-bare.json envelopes-named.json
```

### What it reports

- **precision, as a band** — the load-bearing number. The low edge assumes every
  unmatched finding is noise, the high edge assumes every one is a real defect the key
  missed, and the width is the key's incompleteness. Narrow it by reading the unmatched
  findings and promoting the real ones into the key, never by averaging the edges.
- **recall** and **behaviour-changing recall**.
- **held-tension false-positive rate** — controls the reader reported as defects. A
  reader that flags deliberately held tensions is worse than no reader, and this is the
  only measurement of that risk anywhere in the corpus.
- **per-class recall** — which of the seven classes it actually reaches.
- **unmatched findings** — the count that sets the precision band's width.

### Why precision, not recall

Every finding the reader returns becomes an **edit to a real document**, and since
`RFC-KI-0022`'s loop was cut to a single pass, **nothing reads the file afterwards**. A
reader that reports plenty and is right rarely therefore costs more than it saves: the
misses are defects you already had, but the false positives are damage you did not.

This is why the nine-pass replay never converged (`EVID-KI-0029` §Convergence: 9 → 1 → 4,
3 → 1 → 5, 10 → 4 → 6, every document rising on its final pass). The mechanical tier has
an oracle and terminates; this read has none, so feeding its output back into more edits
is a random walk that modifies the file at every step. Measure precision before anyone
argues for re-enabling a second pass — including on the strength of this README.

### Reading a result honestly

One run of each arm is **one observation, not a result.** The reader is a model and its
findings vary run to run (`ADR-KI-0014` § Model-judgment variance). Run several before
reporting a difference, and never report a single-run delta as an answer to OQ1.

Two planted defects are marked `also_mechanical` because `validate --target source`
catches them too — measured, not assumed: the linter finds exactly those two across the
fixture set and nothing else. `EVID-EVAL-0001`'s misfiled row is the discriminator, and
it is unreachable by arithmetic **by construction**: moving a row between buckets
preserves every total.
