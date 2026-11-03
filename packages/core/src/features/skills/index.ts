import type { Skill } from "./types.js";
import { corpusNavigation } from "./corpus-navigation.js";
import { interpretingDecisions } from "./interpreting-decisions.js";
import { reportingIssues } from "./reporting-issues.js";

export type { Skill } from "./types.js";

/**
 * The baked-in skill registry. Order matters — it is the recommended reading
 * order, with corpus-navigation as the entry point.
 */
export const SKILLS: readonly Skill[] = [corpusNavigation, interpretingDecisions, reportingIssues];

/** All skill names, in registry order. */
export function listSkillNames(): string[] {
  return SKILLS.map(s => s.name);
}

/** Look up a skill by exact name. Returns undefined if not found. */
export function getSkillByName(name: string): Skill | undefined {
  return SKILLS.find(s => s.name === name);
}
