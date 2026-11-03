/**
 * Shared vocabulary for the three frontmatter schema modules.
 */

import type { z } from "zod";

/** Convert readonly array to a Zod enum tuple [first, ...rest]. */
export function toEnumTuple<T extends string>(arr: readonly T[]): [T, ...T[]] {
  return arr as unknown as [T, ...T[]];
}

/** Field-level outcome of one document's frontmatter check. */
export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

/**
 * Remap a schema's Zod issues to error strings, factoring out the loop boilerplate the
 * three frontmatter validators share: the dotted `path`, and whether the offending
 * top-level key is actually present (an absent required field reads differently from a
 * present-but-malformed one). Each caller supplies only its own per-issue wording, so the
 * exact messages — asserted by tests — stay local to the schema that owns them.
 */
export function collectSchemaErrors(
  issues: readonly z.core.$ZodIssue[],
  data: Record<string, unknown>,
  mapIssue: (issue: z.core.$ZodIssue, path: string, present: boolean) => string,
): string[] {
  return issues.map(issue => {
    const path = issue.path.join(".");
    const topKey = issue.path[0] as string | undefined;
    const present = topKey !== undefined && data[topKey] !== undefined;
    return mapIssue(issue, path, present);
  });
}
