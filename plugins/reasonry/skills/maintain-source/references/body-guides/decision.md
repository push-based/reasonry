# Decision body guide

`scaffold_document` writes the decision's required headings from the configuration (`get_config`,
the `decision` type's `template`). What each section needs:

| Section                 | Signal                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Context                 | Quantified problems, concrete scenarios, evidence document references. "87/100 severity" > "there's a bottleneck." |
| Decision                | Write for someone joining in 6 months. Use tables/diagrams for comparisons.                                        |
| Consequences            | Split positive / negative. Be honest: "new abstraction every consumer must adopt" > "slightly more complex."       |
| Alternatives Considered | 2–3 options with rejection reasons.                                                                                |

## Length

Budget by decision points, not by importance. A document overruns on argument, not on decisions.

| Decision kind                              | Typical shape                                | Body budget |
| ------------------------------------------ | -------------------------------------------- | ----------- |
| Operating principle or policy, no mechanism | numbered principles, no tables               | ≤ 90 lines  |
| Single mechanism or structural choice       | 3–5 decision points, one table                | ≤ 120 lines |
| Multi-point schema or contract change       | 6–9 decision points, field tables, migration | ≤ 250 lines |

Over the largest budget, split the decision or move the excess out: the argument to an open question, the measurement to an evidence document. Drafting history doesn't belong anywhere: git keeps it. Length is not evidence of rigor.

### Section caps

Marked ✓ below are checked by `validate` as warnings; the rest are read at review.

| Section        | Cap                                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------------- |
| `summary`      | ✓ The configured sentence cap; aim for 1–3. What was decided and what it replaces. No argument, no method notes, no section references       |
| Context        | ~250 words. What forced the choice, quantified. Not a literature review, not a drafting history                |
| Decision       | Numbered points. Each is one bold claim plus ≤ 3 sentences, or a table. A point needing more is two points, or belongs in an open question |
| Consequences   | ≤ 5 positive, ≤ 5 negative, one sentence each. No citations                                                      |
| Alternatives Considered | 2–4. Each states what it was and why it was rejected, in ≤ 3 sentences                                 |
| Open Questions | Optional. ≤ 5 rows, one sentence each                                                                           |
| Links          | Bare list. Annotate only where the relation is not obvious, one clause                                          |

✓ **No other top-level sections.** Scope, terminology, and compliance belong inside the decision point they qualify — name the actor and the occasion there, not in a section of their own. `## Challenge` is the further section the challenge gate writes.

The section set, the accepted spellings, the line ceiling, and the sentence cap live in the workspace configuration, in the `decision` type's `template`. Change them there, not here.

## Register

Follows [register.md](./register.md), which governs all three body types. A decision takes no
carve-out from it: it reads as a decision on the record, not as an essay defending one, and rule 2's
ban on rhetorical questions applies to it in full.

## Review

Name the teams the decision binds in `reviewers`, never a person. A decision is accepted only
through the [challenge gate](../lifecycle/challenge-gate.md); declining it makes it `rejected`, with
the reason in Context.

Supersession, absorption, retirement, and refinement are written on the **older** decision:
[statuses.md](../lifecycle/statuses.md) § Retiring a document.

## Acceptance Checklist

- [ ] All required frontmatter fields present (`validate` reports any that are missing)
- [ ] `summary` captures the core decision in ≤ 3 sentences
- [ ] Body is within the § Length budget for its decision kind, and carries no section outside the template
- [ ] Body passes every rule in [register.md](./register.md), with no decision carve-out
- [ ] `validate` reports no `Template:` warning for this file
- [ ] Tags set from the initiative's vocabulary (`get_config` with the initiative)
- [ ] Context is quantified and evidence-backed
- [ ] Decision is explicit and self-contained
- [ ] Consequences list both positive and negative tradeoffs
- [ ] At least one alternative considered
- [ ] Supporting evidence documents and related decisions/open questions listed in `links` (flat
      IDs, no nesting)
