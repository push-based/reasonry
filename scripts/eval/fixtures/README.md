# Planted-defect fixtures

**These are not real documents.** Every file here contains deliberate, catalogued defects
and deliberate held tensions that must *not* be reported as defects. They are the answer
key for the `document-self-consistency-reader` eval, and they exist to be got wrong.

They live outside `source/`, so `validate`, `rebuild_graph`, and the MCP tools never see
them. Their `initiative: eval-fixture` and `*-EVAL-*` ids are a second signal. Do not
move them into an initiative, do not link them from a real document, and do not fix
anything in them — a fixed fixture measures nothing.

## What each one holds

| File | Planted | Controls |
| ---- | ------- | -------- |
| `ADR-EVAL-0001` | count-vs-list, two competing check sets, `gate` in two senses, one ungoverned outcome (applicability) | Alternatives Considered, two Negative consequences |
| `RFC-EVAL-0001` | frontmatter adopting what the body never decided, an all-are-mechanical overstatement, an orphaned promise | Option A/B contrast, a labelled Open Question, the Tradeoffs table |
| `EVID-EVAL-0001` | buckets that do not sum, a **misfiled row**, `applies` used as `clears`, an exempt-by-design claim the body contradicts | Does Not Validate ×2, Tensions Identified |

The full key — class, marker, behaviour-changing flag, and why each control is a control
— is [`../consistency-gold-set.json`](../consistency-gold-set.json).

## The one to watch

`EVID-EVAL-0001`'s **misfiled row** is the discriminator. Its stated reason restates a
different bucket's definition, and moving a row between buckets **preserves every
total** — so no amount of arithmetic reveals it and `validate --target source` provably
cannot reach it. Two planted defects in the set are deliberately also mechanical
(`also_mechanical: true`) precisely so the eval can report how much of the reader's yield
the free tier already covers. If the reader finds only those, it is not earning its
dispatch.

## Editing them

Change a fixture and you invalidate the run before it. If you add a defect, add its key
entry in the same commit; if you change a section heading, check the `marker` strings
still resolve — scoring matches findings to the key by marker substring, so a stale
marker silently reads as a miss.
