/**
 * Skill definitions baked into the MCP server.
 *
 * Skills are procedural reasoning guides for agents working with the documentation
 * knowledge base. They are NOT domain facts (those live in decisions/open questions/evidence documents) and NOT
 * synthesized knowledge (that lives in the wiki). A skill tells an agent how to navigate
 * the corpus, how far to trust what it finds, how to report issues, and how to change the
 * corpus. The types, ID rules, and statuses in a body come from the workspace
 * configuration when the skill is loaded, so a body never names a status
 * the workspace doesn't have.
 */
import type { WikiphantConfig } from "../../kernel/config/schema.js";

export type SkillConfig = Pick<WikiphantConfig, "types">;

export interface Skill {
  /** Stable identifier used as the `name` argument to `get_skill`. */
  name: string;
  /** One-line summary shown in the catalog. */
  description: string;
  /** Activation terms — surfaced in the catalog to help agents pick a skill. */
  keywords: string[];
  /** Whether only the keeper (maintainer) server serves the skill. */
  keeperOnly?: boolean;
  /** Full markdown guidance, rendered for one workspace configuration. */
  body: (config: SkillConfig) => string;
}
