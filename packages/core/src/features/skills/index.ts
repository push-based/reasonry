import type { Skill } from "./types.js";
import { corpusNavigation } from "./corpus-navigation.js";
import { corpusMaintenance } from "./corpus-maintenance.js";
import { reportingIssues } from "./reporting-issues.js";

export type { Skill, SkillConfig } from "./types.js";

/**
 * The baked-in skill registry. Order matters: it is the recommended reading
 * order, with corpus-navigation as the entry point. The Reader server serves the skills
 * that aren't Keeper-only.
 */
export const SKILLS: readonly Skill[] = [corpusNavigation, reportingIssues, corpusMaintenance];

/** The skills a server serves: every skill on the Keeper server, fewer on the Reader one. */
export function skillsFor(server: "keeper" | "reader"): Skill[] {
  return SKILLS.filter(s => server === "keeper" || !s.keeperOnly);
}

/** All skill names, in registry order. */
export function listSkillNames(): string[] {
  return SKILLS.map(s => s.name);
}

/** Look up a skill by exact name. Returns undefined if not found. */
export function getSkillByName(name: string): Skill | undefined {
  return SKILLS.find(s => s.name === name);
}
