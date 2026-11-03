# Migration fixture corpus

Synthetic fixtures reproducing the link-schema-simplification migration's hard cases. None of
these documents describe a real project — they are two placeholder initiatives,
`example-alpha` and `example-beta`, authored only to exercise the migrator's edge cases.
Bodies are one-line `FIXTURE:` stubs; only the frontmatter link structure carries meaning.

The migrator (`scripts/migrate-link-schema.mjs`) rewrites the old nested `links:` mapping
into a flat `links: []` array plus the top-level fields `succeeded_by` / `resolves` /
`refined_by`. `migrate-link-schema.test.ts` stages a copy of this corpus, runs the migrator,
and pins its output — so the expected values live in the test, not in this file.

## Transform applied

```
links:        sorted-unique( links.related ∪ links.evidence )
succeeded_by: sorted-unique( superseded_by[scalar] ∪ links.absorbed_by ∪ links.partially_superseded_by
                              ∪ {B : links.supersedes(B) ∋ A} ∪ {B : links.absorbs(B) ∋ A} )
resolves:     links.resolves            (top-level, as-is)
refined_by:   links.refined_by          (top-level, as-is, direction unchanged — loser-side)
DROPPED:      links.depends_on          (logged, never silent)
CONSUMED:     links.supersedes, links.absorbs   (removed from source, folded into TARGET's succeeded_by)
SPLIT:        links.resolved_by         (PAIRED → key dropped, target keeps the forward edge;
                                         UNPAIRED → whole document refused)
```

Cross-file folds are computed only over documents present in this corpus. Several references
point at ids that are deliberately absent (kept small on purpose) — those are called out
per-case below and must not be mistaken for dangling-reference bugs.

## Two assumptions this transform encodes

1. **Empty top-level fields are omitted.** `succeeded_by` / `resolves` / `refined_by` are
   written only when non-empty. `links: []` is the one exception — it always replaces the old
   `related` / `evidence` sub-keys, since the YAML anchor must exist even when empty.
2. **`resolved_by` is split by pairing, never promoted to a fourth top-level key.** PAIRED
   (the target already carries the forward `resolves`) → the redundant reverse key is dropped
   and the target is untouched. UNPAIRED (no forward edge anywhere in the corpus) → the whole
   document is refused, left byte-identical, and reported for a human. So there are **three**
   top-level link fields, and no document emits `resolved_by`.

## Cases exercised

| case | what | fixtures |
|---|---|---|
| 1 | four YAML array shapes: inline flow, block list, multi-line flow **with trailing comma**, empty | `ADR-ALPHA-0034` (1a), `example-alpha/context/glossary.md` (1b), `ADR-ALPHA-0024` (1c), `example-alpha/context/charter.md` (1d) |
| 3 | supersession merge — four successors from two relations | `ADR-ALPHA-0047` (the hard case), `ADR-ALPHA-0051` (no-scalar variant), `ADR-ALPHA-0024`/`0025`/`0026` (already-paired fold) |
| 4 | accepted doc that gains a successor | `ADR-BETA-0041` |
| 5 | cross-initiative folds | `ADR-ALPHA-0047`'s `succeeded_by` pulls from `example-beta`; `ADR-ALPHA-0013` `refined_by` targets `ADR-BETA-0072` (D6 negative-space target) |
| 6 | `resolved_by` — paired dropped, unpaired refused | `RFC-ALPHA-0007` (refused, mixed targets), `RFC-ALPHA-0015` (refused, EVID target), `ADR-ALPHA-0061` (paired contrast) |
| 7 | `related` ∩ `evidence` dedupe | `RFC-ALPHA-0019` |
| 8 | non-unique singleton id across initiatives | `CHARTER` exists in both `example-alpha` and `example-beta`; `CONTEXT-GLOSSARY` and `EVID-BETA-0003` each link the bare id `CHARTER` and must resolve to their own initiative |

Comment-in-`links:`-block handling (rewrite, carry-through, re-emission) is covered by the
seeded `DEFECT`/`hazard` cases inside `migrate-link-schema.test.ts`, which write their own
documents rather than depending on a fixture.

## Directory layout

```
example-alpha/     product-style initiative (adr_prefix ADR-ALPHA)
example-beta/      governance-style sibling (adr_prefix ADR-BETA) — a second initiative is
                   required for the cross-initiative hazards (cases 5 and 8)
```

Do not hardcode the document count in a test — `migrate-link-schema.test.ts` derives it by
walking the tree, so adding a fixture does not break unrelated assertions.
