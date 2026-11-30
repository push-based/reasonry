# Evidence document body guide

## When to Create

| Situation                                             | Action             |
| ----------------------------------------------------- | ------------------ |
| PoC/experiment with findings                          | Evidence document  |
| Codebase analysis with structured data                | Evidence document  |
| Benchmarks, metrics, screenshots backing a decision   | Evidence document  |
| Decision/open question needs data too large to inline | Evidence document  |
| Trivial or ephemeral data                             | No document needed |

Rule: if data takes >1 paragraph in a decision and someone might ask "how did we validate this?" →
evidence document.

## Shape and length

An evidence document has exactly two required sections; the rest of its shape follows the KIND of evidence, and unknown sections are **not** flagged — the headings follow what was measured.

| Shape | Sections |
| ----- | -------- |
| **Required, both kinds** | What This Evidence Is · Links |
| Measurement | + How to Reproduce · Result · Interpretation |
| Craft reference | + Techniques · When it applies & caveats · Source & Provenance |

The accepted spellings, the summary cap, and the line ceiling live in the workspace configuration,
in the `evidence` type's `template`, and `validate` reports them. The two-kinds split above isn't
there: it is a judgement about what was measured, and it stays here.

## Register

Follows [register.md](./register.md). One carve-out: Interpretation is where opinion belongs, so rule 5, cite rather than re-argue, applies to What / Result and not to it.

## Body Signals

`scaffold_document` writes the two required headings. Add the block for the kind of evidence this
is, from the table above. Evidence documents prioritize **reproducibility and data** over opinion.

| Section          | Signal                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------- |
| What             | 3–5 sentences: what claim is validated, what was measured, scope                          |
| How to Reproduce | Enough for someone else to verify (branches, commands, environment, scripts)              |
| Result           | **Structured data** — tables preferred. Validation matrices, scoring tables, comparisons. |
| Interpretation   | Only section where opinion is appropriate. Separate observations from interpretation.     |

### Result

A result table carries a status badge and a confidence rating per row, so a reader scanning the
table sees which findings hold without reading the prose around it.

| Item   | Finding   | Status       | Confidence          |
| ------ | --------- | ------------ | ------------------- |
| {item} | {finding} | ✅ / ⚠️ / ❌ | High / Medium / Low |

Split a multi-dimensional result into one H3 per dimension rather than widening a single table.

### Interpretation

Three H3s, in this order. The middle one is the one authors skip, and it is what keeps an evidence
document usable by a reader who disagrees with its conclusion.

| Heading             | Holds                                                                       |
| ------------------- | --------------------------------------------------------------------------- |
| Validates           | Which decisions or open question hypotheses the data supports, and why      |
| Does Not Validate   | Which assumptions or claims the data undermines, with specifics             |
| Tensions Identified | Contradictions between existing decisions, or results that need a follow-up |

## Status

A new evidence document starts `active`. There is no rejected status: new data that contradicts it
is a new evidence document, and the older one becomes `superseded` with `succeeded_by` naming the
newer one. A reader follows that chain one step at a time to the current measurement, so leave it
complete and write nothing on the newer evidence document.

## Common Patterns

| Pattern                      | Key elements                                                                  | Example                                                 |
| ---------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------- |
| **PoC Validation**           | Validation matrix (decision req → status), implementation notes, gap analysis | EVID-PROJ-0004: cache-invalidation PoC vs DEC-PROJ-0005 |
| **Module Scoring**           | Scoring rubric, module table, summary stats, priority bands                   | EVID-PROJ-0006: module readiness                        |
| **Stakeholder Confirmation** | Meeting context, key decisions, action items                                  | EVID-PROJ-0005: executive sponsorship post-demo         |
| **Failure Analysis**         | Timeline, root cause, impact, lessons learned                                 | EVID-PROJ-0003: deployment rollback post-mortem         |

## Provenance (Relocated evidence documents)

```yaml
provenance:
  original_id: EVID-OLD-0003
  original_initiative: old-initiative
  relocated_date: 2026-04-04
  reason: "old-initiative sunset — evidence relevant to my-initiative governance"
```

## Acceptance Checklist

- [ ] All required frontmatter fields present (`validate` reports any that are missing)
- [ ] `summary` captures what was measured/proven in ≤ 3 sentences
- [ ] Tags set from the initiative's vocabulary — tag **what the evidence is about**, not the decision it supports
- [ ] "What This Evidence Is" clearly states what is validated
- [ ] "How to Reproduce" has enough detail for verification
- [ ] Results presented as structured data (tables preferred)
- [ ] Interpretation separates observation from opinion
- [ ] Decisions/open questions this evidence supports listed in `links` (flat IDs; the citing document may list it too)
- [ ] Raw artifacts (MR links, scripts) referenced
- [ ] `validate` reports no `Template:` warning for this file
