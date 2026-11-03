# ADR Mode

`scaffold_document` writes the four required headings, projected from `templates.adr` in
`docs-mcp.config.json`. Key quality signals per section:

| Section      | Signal                                                                                                |
| ------------ | ----------------------------------------------------------------------------------------------------- |
| Context      | Quantified problems, concrete scenarios, EVID references. "87/100 severity" > "there's a bottleneck." |
| Decision     | Write for someone joining in 6 months. Use tables/diagrams for comparisons.                           |
| Consequences | Split positive / negative. Be honest: "new abstraction every consumer must adopt" > "slightly more complex."  |
| Alternatives Considered | 2–3 options with rejection reasons.                                                        |

## Length

Budget by decision points, not by importance. A document overruns on argument, not on decisions.

| Decision kind                              | Typical shape                                | Body budget |
| ------------------------------------------ | -------------------------------------------- | ----------- |
| Operating principle or policy, no mechanism | numbered principles, no tables               | ≤ 90 lines  |
| Single mechanism or structural choice       | 3–5 decision points, one table                | ≤ 120 lines |
| Multi-point schema or contract change       | 6–9 decision points, field tables, migration | ≤ 250 lines |

Over the largest budget, split the ADR or move the excess out: the argument to an RFC, the measurement to an EVID, the drafting history to the changelog. Length is not evidence of rigour.

### Section caps

Marked ✓ below are checked by `validate --target source` as warnings; the rest are read at review.

| Section        | Cap                                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------------- |
| `summary`      | ✓ 3 sentences. What was decided and what it replaces. No argument, no method notes, no section references       |
| Context        | ~250 words. What forced the choice, quantified. Not a literature review, not a drafting history                |
| Decision       | Numbered points. Each is one bold claim plus ≤ 3 sentences, or a table. A point needing more is two points, or belongs in an RFC |
| Consequences   | ≤ 5 positive, ≤ 5 negative, one sentence each. No citations                                                      |
| Alternatives Considered | 2–4. Each states what it was and why it was rejected, in ≤ 3 sentences                                 |
| Open Questions | Optional. ≤ 5 rows, one sentence each                                                                           |
| Links          | Bare list. Annotate only where the relation is not obvious, one clause                                          |

✓ **No other top-level sections.** Scope, terminology, and compliance belong inside the decision point they qualify — name the actor and the occasion there, not in a section of their own. `## Challenge` is the one further section the contract admits.

The section set, the aliases, the line ceiling, and the sentence cap live in `docs-mcp.config.json` under `templates.adr`. Change them there, not here.

## Register

Follows [register.md](./register.md), which governs all three body types. An ADR takes no carve-out
from it: it reads as a decision on the record, not as an essay defending one, and rule 2's ban on
rhetorical questions applies to it in full.

## File Placement

| Status                 | Location              |
| ---------------------- | --------------------- |
| `draft`                | `decisions/draft/`    |
| `proposed`             | `decisions/proposed/` |
| `accepted`             | `decisions/accepted/` |

## Review Gates

Populate reviewers on `proposed` with team or organisation names, never individuals, scoped to the teams the decision binds. Consensus-based:

- **Accept** → `status: accepted`, move to `accepted/`
- **Request changes** → author revises
- **Reject** → `status: rejected`, document reason in Context

## Maintenance Patterns

Supersession, absorption, archival and refinement are all authored on the **older** ADR, and the
mechanics are in [status-transitions.md](../lifecycle/status-transitions.md) § Retiring a Document —
the status, the field, the file move, and what each banner must say.

Run them through `transition` mode rather than by hand where a tool path exists.

## Acceptance Checklist

- [ ] All required frontmatter fields present (`validate` reports any that are missing)
- [ ] `summary` captures the core decision in ≤ 3 sentences
- [ ] Body is within the § Length budget for its decision kind, and carries no section outside the template
- [ ] Body passes every rule in [register.md](./register.md), with no ADR carve-out
- [ ] `validate --target source` reports no `Template:` warning for this file
- [ ] Tags set from the initiative's declared vocabulary (its `initiative.json`)
- [ ] Context is quantified and evidence-backed
- [ ] Decision is explicit and self-contained
- [ ] Consequences list both positive and negative tradeoffs
- [ ] At least one alternative considered
- [ ] Supporting EVIDs and related ADRs/RFCs listed in `links` (flat IDs, no nesting)
- [ ] File in correct status subfolder
