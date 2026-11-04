# Retrieval recall harness (RFC-KI-0007, Option B)

A diagnostic that measures how well `search()` retrieves the
documents a query should return. It computes **recall@k** and **MRR** over a
hand-curated gold set of `query → expected-doc` pairs.

The planted defects for the `document-self-consistency-reader` eval live in the test initiative,
and `evals/fixtures/test-initiative-answer-key.md` lists them.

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

