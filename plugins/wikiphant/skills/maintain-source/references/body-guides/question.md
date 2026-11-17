# Open question body guide

## When open question vs decision

If you can write a clear Decision section without needing feedback → **decision**. If the Decision would start with "it depends" → **open question** first.

## Body Signals

`scaffold_document` writes the open question's required headings from the configuration
(`get_config`, the `question` type's `template`). What each section needs:

| Section           | Signal                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------- |
| Summary           | One paragraph, business-friendly. Reader knows if the open question is relevant to them. |
| Problem Statement | Quantified friction, concrete scenarios, existing decision/evidence document refs.       |
| Goals             | 3–5 measurable items.                                                                    |
| Non-Goals         | Explicit exclusions — prevents scope creep.                                              |
| Proposal          | ≥2 options with pros/cons. Tables/diagrams where helpful.                                |
| Tradeoffs         | One row per dimension, one column per option. Questions belong here.                     |
| Rollout Plan      | Phased, each phase naming its scope. Migration steps where one is needed.                |
| Risks             | Every risk has a mitigation.                                                             |
| Open Questions    | Mark answered inline with strikethrough + answer.                                        |

## Shape and length

The section set, the accepted spellings, the summary cap, and the line ceiling live in the workspace
configuration, in the `question` type's `template`, and `validate` reports them as warnings. Change
them there, not here.

Status updates and negotiation notes get no section of their own: put them in the section they
change. Above the ceiling, split the open question or move the measurement to an evidence document.

## Register

Follows [register.md](./register.md). One carve-out: an open question weighs options, so its Tradeoffs and Open Questions sections legitimately hold questions — rule 2 does not carry over.

## Discussion and resolution

1. A new open question starts `open`. Name the reviewing teams in `reviewers`.
2. Update the body as answers come in. Strike through answered questions and write the answer next
   to them.
3. If the question needs data, write an evidence document and add it to `links`.
4. An accepted decision that answers the open question resolves it, and a dropped question rejects
   it: [statuses.md](../lifecycle/statuses.md). The open question is never deleted.

## Provenance (Relocated open questions)

```yaml
provenance:
  original_id: Q-OLD-0002
  original_initiative: old-initiative
  relocated_date: 2026-04-04
  reason: "old-initiative sunset — integration strategy relevant for my-initiative"
  history: "OLD-0001 → DEC-PROJ-0010"
```

## Acceptance Checklist

- [ ] All required frontmatter fields present (`validate` reports any that are missing)
- [ ] `summary` captures the proposal in ≤ 3 sentences
- [ ] Tags set from the initiative's vocabulary — tag the **problem domain**, not the solution
- [ ] Summary is business-friendly
- [ ] Goals and non-goals explicit
- [ ] ≥2 options with pros/cons
- [ ] Risks have mitigations
- [ ] Open questions listed
- [ ] Reviewers assigned
- [ ] Cited decisions/evidence documents listed in `links` (flat IDs, no nesting)
- [ ] `validate` reports no `Template:` warning for this file
