/**
 * Shared sourcing-integrity rules, interpolated into every skill body so that
 * an agent consuming this server over MCP receives them no matter which skill
 * it loads first (external agents do not have the workspace's AGENTS.md).
 *
 * The workspace's own always-on copy lives in AGENTS.md. This is the
 * consuming-agent-facing restatement, scoped to reading the corpus and filing
 * reports — it deliberately omits the recency-marker writing habit, which only
 * applies to authoring source docs.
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
