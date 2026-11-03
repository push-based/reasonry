# Decision Set: <decision question>

**Initiative:** <slug>
**Date:** YYYY-MM-DD
**Brief:** `source/raw/YYYY-MM-DD-<topic-slug>-brief.md` (or: no brief — axes from conversation)
**Boundary:** <what this run did not try to settle>
**Feeds:** maintain-source create mode → <ADR | RFC>

> **Not a record of decision.** This file is an input to create mode. Only the document create mode
> writes is the record. It lives in `source/raw/`, is not scanned into the graph, and is never linked
> from any document's frontmatter or body.

---

## 1. Settled positions

One row per axis that was asked and answered. `Grounding` is what the answer rests on — an admissible
source section, or **invented** where the author constructed the rule.

| # | Axis | Position taken | Grounding | Live state read |
| - | ---- | -------------- | --------- | --------------- |
| 1 | <the choice> | <what was chosen> | ADR-PROJ-0012 §Decision | <what was counted/read, and the value> |
| 2 | <the choice> | <what was chosen> | **invented** — nearest support EVID-PROJ-0031 §Result | not state-dependent |

**Invented positions carry a cost.** Each one above marked `invented` is the author's own
construction and must be visible as such in the document create mode writes: an artifact that cannot
cite an admissible source says so rather than implying one.

---

## 2. Retired axes

Axes that were **not** asked because live state or an earlier answer made every branch inapplicable.
A retirement is an outcome, not a skip — each needs its reason and the evidence behind it.

| # | Axis | Retired because | Evidence |
| - | ---- | --------------- | -------- |
| 3 | <the choice> | every branch presumes a condition live state contradicts | <what was read, and the value> |

---

## 3. Deferred / still open

Axes deliberately left unanswered, and what would settle them.

| # | Axis | Why deferred | What would settle it |
| - | ---- | ------------ | -------------------- |
| 4 | <the choice> | out of the stated boundary | a separate decision on <X> |

---

## 4. New axes surfaced during elicitation

Axes the brief did not contain, raised by an earlier answer. Note whether each was asked or carried
forward.

| Axis | Raised by | Disposition |
| ---- | --------- | ----------- |
| <the choice> | answer to axis 1 | asked / deferred / retired |

---

## 5. Handoff to create mode

**Document type:** ADR \| RFC — **why:** <consensus exists ⇒ ADR; options still open ⇒ RFC>

**Document count:** one \| <n> — **why:** <one decision ⇒ one document. Positions that stand or fall
independently are separate decisions: name each document and what it settles. This field binds create
mode — see its Step 0>

**What the document must settle:** <the settled positions above, as the decisions the body records>

**What the document must NOT claim:** <positions marked invented, anything an RFC-only source
touched — an RFC establishes that a question exists, never what is true>

**Companion evidence:** <EVID needed per create mode's evidence gate, or "none — no measurement
claim">

**Scope-drift notes:** <any question that drifted from portable policy toward local configuration,
and how it was handled>
