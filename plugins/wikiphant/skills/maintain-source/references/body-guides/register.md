# Register

The prose register for every document this skill writes — decision, open question, evidence
document, and the supporting `plan/` and `context/` files alike. Each body guide points here and
states its own carve-out.

A source document reads as a record, not as an essay defending one.

1. **Declarative present.** "`links` is a flat array of bare IDs." Not "we have decided that links should be".
2. **No rhetorical questions.** A question mark appears only in an Open Questions row. ✓ `validate` enforces this for the sections the `decision` type's `template` lists in `noQuestionsIn`, usually Decision alone. Everywhere else the rule is read at review. *(An open question carves this out — see question.md.)*
3. **No aphorism.** Cut epigrams, reversals, and chiasmus. State the rule; delete the line that admires it.
4. **No drafting history.** Amendments written and withdrawn, review rounds, defect counts, and what a pass "surfaced" belong in one sentence in Open Questions at most. Git keeps the rest.
5. **Cite, do not re-argue.** A citation is a pointer. The argument lives in the evidence document or open question it points at. *(An evidence document carves this out for Interpretation — see evidence.md.)*
6. **One em-dash per paragraph.** The em-dash appositive is what makes a short document read long.
7. **No intensifiers or self-assessment.** Let the measurement or the citation carry the weight; a claim strong enough to need an intensifier needs an evidence document behind it instead. Drop "extremely", "wholesale", "outright", "precisely", "honest limits", "measurably", and "load-bearing" used for emphasis.
8. **Grounding is a marker, not a paragraph.** `_Source:` where a source carries the point, 💡 **Invented.** where none does; no prose defending the inference. The marker is 💡 rather than ⚠️ because an unsourced position is an origin, not a hazard — and ⚠️ already means a warning in `validate` output and a banner in a superseded document.
9. **The workspace's writing rules hold too.** The section "When you write" in the workspace's `AGENTS.md` sets how to paraphrase and attribute, what to record instead of a judgement, how to date what will go stale, and how to cite. This file doesn't repeat them.

| Avoid                                                                       | Prefer                                                                       |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| "A policy nobody can be checked against is not governing anything."         | Delete. The decision point already names the actor and the check             |
| "Two amendments were drafted and both withdrawn before acceptance, the first because…" | "DEC-X is not amended. See Open Questions."                       |
| "Shared vocabulary alone is not a defect — an unexamined overlap is."       | "An overlap with no mutual anti-trigger and no recorded reason is a defect." |
| "The machinery justifying the vocabulary was machinery for maintaining it." | "Only two engine surfaces read link types; the rest are type-agnostic."      |
| "This is an extremely load-bearing constraint."                             | "The constraint is measured in EVID-X §Result." Or drop the emphasis         |
