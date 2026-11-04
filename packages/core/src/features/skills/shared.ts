/**
 * Shared sourcing-integrity rules, interpolated into every skill body so that an agent
 * receives them no matter which skill it loads first. They are the engine's copy of the
 * rule against false absence (decisions 12 and 57): the workspace's AGENTS.md holds only
 * local rules.
 *
 * Single source of truth: edit here, not in the individual skill bodies.
 */
export const SOURCING_RULES = `## Sourcing integrity (hard rules)

Non-negotiable when reading the corpus or filing reports. False absence —
claiming something does not exist without searching for it — is the most common
failure mode against this corpus, ahead of fabrication.

- **No false absence.** Never conclude that no document covers a topic without
  an exhaustive search: \`search\` with several phrasings, then \`list_documents\`
  by type and tag. When you assert absence, name the searches you ran.
- **Search-completeness.** When you scan the corpus, enumerate — do not sample.
  If you checked only part of it, say so; a partial scan reported as complete
  produces confident wrong answers.
- **No fabrication.** Never invent IDs, statuses, dates, owners, or links.
  Obtain IDs from \`search\` / \`list_documents\` and confirm them with
  \`read_document\` before citing them. Mark unknowns \`TBD\`.
- **Over-include and label.** When unsure whether something is relevant, include
  it and flag the uncertainty rather than dropping it silently.`;
