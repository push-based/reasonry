/**
 * Skill definitions baked into the MCP server.
 *
 * Skills are procedural reasoning guides for agents consuming the documentation
 * knowledge base. They are NOT domain facts (those live in ADRs/RFCs/EVIDs) and
 * NOT synthesized knowledge (that lives in the wiki). A skill tells an agent how
 * to navigate the corpus, interpret governed decisions, and report issues.
 *
 * Skills are intentionally shipped as code (not read from a configurable root)
 * so they travel with the server regardless of what consumes it.
 */
export interface Skill {
  /** Stable identifier used as the `name` argument to `get_skill`. */
  name: string;
  /** One-line summary shown in the catalog. */
  description: string;
  /** Activation terms — surfaced in the catalog to help agents pick a skill. */
  keywords: string[];
  /** Full markdown guidance returned when the skill is loaded. */
  body: string;
}
