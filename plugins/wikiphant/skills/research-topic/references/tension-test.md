# The Tension Test

How to decide whether two documents are genuinely in tension, or merely both about the same topic.

---

## Why this needs a test rather than a definition

The corpus classifies nothing for you. `links` is untyped, so every pair arrives unlabeled and the
relation is entirely your inference — there is no bland default sitting in the data to fall back on,
and no edge that can contradict you. Asked to name a relation with nothing to anchor against, an
agent reliably reaches for the most interesting label that plausibly fits, because "in tension"
feels like better work than "both about caching". That bias has to be designed against, and
definitions do not do it — a definition is something you can talk yourself into. A test can fail.

The failure modes are also **asymmetric**, which is why the default matters:

- "Merely related" is *honestly vague*. A reader knows to verify it. The error is self-correcting.
- "In tension" is a **claim**. The brief builds on it, the author frames a decision around it, and
  nobody re-checks. A false tension compounds silently.

So: **default to merely-related, and set a high bar to leave it.**

---

## The discriminating test

> Write one concrete situation in which following A's guidance means **not** following B's.
> Name the specific choice, both branches, and what each costs.

- Can you write it, with specifics? → **tension**. Put it in the brief as an axis.
- Is the best you can manage "they emphasise different things", or "A is broader than B"? →
  **merely related**. Stop. Do not soften it into an axis.

The test is deliberately hard to pass by paraphrase. If the situation you wrote could be resolved by
someone reading both documents and doing both, it was never a tension.

---

## Explicit negatives

These are the cases that most often get mislabelled. None of them is a tension.

| Case | What it actually is |
| ---- | ------------------- |
| Two documents on the same topic | Being on the same topic is not a conflict. Topic overlap is the single most common source of invented axes. |
| Two documents that list each other in `links` | Adjacency. The edge is untyped, so it asserts nothing — and because reverse links are never authored, its *absence* asserts nothing either. Neither direction is evidence for or against a tension. |
| One document sharpens another | A refinement — `refined_by` on the older one where it was formalised. Both hold; there is no choice to make. |
| One document replaced another | `succeeded_by` plus a retired status. Cite the successor — walk the chain to the live tip — and move on. |
| One document was *partly* overtaken | `succeeded_by` with the older document still live. Both govern, and the older one's body banner says which part each owns. Not an axis. The exception worth looking for: a banner that never assigns the part actually in dispute — then nothing has settled it, and it is a real axis with the framing already half-written. |
| Both restate the same decision | Redundancy — a consolidation candidate, not a decision input. Route it to `sweep-corpus`. |
| Differently-scoped guidance that co-exists | Scoped overlap. Real, worth noting in the inventory, but nobody has to choose. |
| A difference you cannot trace to a decision someone has to make | A difference. Not every difference is a decision. |

---

## Classifying with the group reader's vocabulary

The group reader already returns a classification per finding, and the research brief reuses it
rather than inventing a parallel scheme:

| Group reader classification | Means | Brief treatment |
| --------------------------- | ----- | ---------------- |
| `contradiction` | Mutually exclusive prescriptions for the same subject | An axis when it's `kind: semantic` and both sides are admissible. The decision is forced. A `kind: structural` pair, or a pair with a provisional decision or an open question on one side, goes in the inventory. |
| `tension` | Overlapping or under-specified; the two can co-exist | An axis only if the discriminating test passes independently. Often it does not. |
| `reconciled` | A later document already resolves it | Not an axis. Cite the resolving document in the inventory. |

Also read its `reconciliation` and `reconciliation_gap` fields. A finding marked `partial` is the
most valuable thing the group reader produces for a research brief: something was decided, but only
for one side, and the uncovered side is a live axis with most of the framing already done.

---

## Evidence discipline inside an axis

An axis states what each side's evidence **actually supports**, not what it is generally taken to
support. Two rules do most of the work:

1. **Check `### Does Not Validate`.** An evidence document that explicitly disclaims a conclusion
   cannot be placed on a branch that depends on it. This is the single most common way a brief
   overstates a side.
2. **An open question is not a side.** An open question may establish only that the matter is
   *unsettled* — never what is true. An open question on the topic belongs in the inventory as exactly
   that, and it is often a signal the axis is already known and unsettled. It never grounds a
   branch.

When two evidence documents genuinely conflict, cite neither as settled — the conflict *is* the
axis.

---

## Inherited vs invented

For every candidate rule the brief might hand to the author — anything shaped "use X when Y" — sort
it into one of two piles, and keep them visibly apart:

- **Inherited** — Y is stated in an admissible source. Name the source and the section.
- **Invented** — Y would be the author's own construction, however reasonable.

Both are legitimate outputs. Only one may be presented as something the corpus already says. Forcing
the split before the piles reach the author is the point; once they blur, the author cannot tell
which decisions they are actually making, and the invariant — nothing is invented — has no way to
bite.

---

## The calibration counter

Record in every brief:

```
pairs examined:        <n>
passed the test:       <m>
```

`m/n` is a check on the test itself, not on the corpus. On a corpus authored coherently by one
person it should be low. A pass rate in the tens of percent means the test did not discriminate —
almost always because topic overlap was read as conflict — and the axes should be re-derived before
anyone acts on them.

This number costs nothing to produce and is the only cheap signal that a brief is systematically
wrong rather than merely incomplete.
