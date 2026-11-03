// ── Zod schema and rules for wiki page frontmatter ──────────────────────────
import { z } from "zod";
import type { Engine } from "../../kernel/engine.js";
import {
  WIKI_CATEGORIES,
  WIKI_INTENTS,
  WIKI_OPERATIONS,
  WIKI_CATEGORY_TO_INTENT,
  WIKI_CATEGORY_TO_DIR,
  isValidAgentRef,
  WIKI_REQUIRED_FIELDS,
} from "../../kernel/doc/constants.js";
import { toEnumTuple, collectSchemaErrors, type ValidationResult } from "./schema-shared.js";

export const WikiFrontmatterSchema = z
  .object({
    title: z.string().min(1),
    summary: z.string().min(1),
    initiative: z.string().min(1),
    category: z.enum(toEnumTuple(WIKI_CATEGORIES)),
    intent: z.enum(toEnumTuple(WIKI_INTENTS)),
    sources: z.array(z.string()).min(1, "sources must not be empty — every wiki page needs at least one source"),
    // Optional. References to agent instruction/rule files this page corresponds to
    // (rule IDs or paths under output/ai/). One-directional: the wiki points to them;
    // they are not modified here.
    agent_refs: z.array(z.string()).optional(),
    last_updated: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD format"),
    last_operation: z.enum(toEnumTuple(WIKI_OPERATIONS)),
  })
  .passthrough();

export interface WikiValidationOpts {
  parentDir?: string;
  fileName?: string;
  validInitiatives?: string[];
  checkSources?: boolean;
  sourceIdIndex?: Set<string>;
  checkIndex?: boolean;
  indexContent?: string;
  relFromWiki?: string;
}

export function validateWikiFrontmatter(
  engine: Engine,
  data: Record<string, unknown>,
  opts?: WikiValidationOpts,
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Parse with wiki schema
  const result = WikiFrontmatterSchema.safeParse(data);

  if (!result.success) {
    // Map Zod errors to match original messages. A wiki required key is treated as missing
    // on any error (no present-check), matching the pre-consolidation behaviour.
    errors.push(
      ...collectSchemaErrors(result.error.issues, data, (issue, path) => {
        if (WIKI_REQUIRED_FIELDS.includes(path as (typeof WIKI_REQUIRED_FIELDS)[number])) {
          if (issue.code === "too_small" && path === "sources") {
            return "sources must not be empty — every wiki page needs at least one source";
          }
          return `Missing required field: ${path}`;
        }
        if (path === "last_updated") {
          return `Invalid last_updated format: "${String(data.last_updated)}" (expected: YYYY-MM-DD)`;
        }
        return `${path}: ${issue.message}`;
      }),
    );
  }

  const fm = result.success ? result.data : data;
  const initiative = fm.initiative as string | undefined;
  const category = fm.category as string | undefined;
  const intent = fm.intent as string | undefined;

  // 2. Initiative validity
  if (initiative && opts?.validInitiatives && !opts.validInitiatives.includes(initiative)) {
    warnings.push(`Non-standard initiative: "${initiative}" (expected: ${opts.validInitiatives.join(", ")})`);
  }

  // 3. Category validity (covered by Zod enum, but check for custom error)
  if (category && !(WIKI_CATEGORIES as readonly string[]).includes(category)) {
    errors.push(`Invalid category: "${category}" (expected: ${WIKI_CATEGORIES.join(", ")})`);
  }

  // 4. Intent validity (covered by Zod enum)
  if (intent && !(WIKI_INTENTS as readonly string[]).includes(intent)) {
    errors.push(`Invalid intent: "${intent}" (expected: ${WIKI_INTENTS.join(", ")})`);
  }

  // 5. Intent matches category default
  if (category && intent && WIKI_CATEGORY_TO_INTENT[category] && intent !== WIKI_CATEGORY_TO_INTENT[category]) {
    warnings.push(
      `Intent "${intent}" differs from category default "${WIKI_CATEGORY_TO_INTENT[category]}" for category "${category}"`,
    );
  }

  // 6. Category matches directory
  if (category && WIKI_CATEGORY_TO_DIR[category] && opts?.parentDir) {
    const expectedDir = WIKI_CATEGORY_TO_DIR[category];
    if (opts.parentDir !== expectedDir) {
      errors.push(`Category "${category}" expects directory "${expectedDir}/" but file is in "${opts.parentDir}/"`);
    }
  }

  // 7. Initiative overview naming
  if (category === "initiative" && opts?.fileName && opts.fileName !== "overview.md") {
    errors.push(`Initiative overview page must be named "overview.md" (got "${opts.fileName}")`);
  }

  // 8. last_operation validity (covered by Zod enum)
  const lastOp = fm.last_operation as string | undefined;
  if (lastOp && !(WIKI_OPERATIONS as readonly string[]).includes(lastOp)) {
    errors.push(`Invalid last_operation: "${lastOp}" (expected: ${WIKI_OPERATIONS.join(", ")})`);
  }

  // 9. Sources validation
  const sources = fm.sources;
  if (sources !== undefined) {
    if (!Array.isArray(sources)) {
      errors.push("sources must be an array");
    } else {
      // Validate source ID formats
      for (const srcId of sources) {
        const matchesPattern = engine.idPatterns().wikiSource.some(p => p.test(srcId as string));
        if (!matchesPattern) {
          errors.push(
            `Invalid source ID format: "${srcId}" (expected: ADR-{prefix}-NNNN, RFC-{prefix}-NNNN, EVID-{prefix}-NNNN, {slug}/CHARTER, {slug}/CONTEXT-NAME, or {slug}/PLAN-NAME)`,
          );
        }
      }

      // Duplicate check
      const seen = new Set<string>();
      for (const srcId of sources) {
        if (seen.has(srcId as string)) warnings.push(`Duplicate source ID: "${srcId}"`);
        seen.add(srcId as string);
      }

      // Source resolution
      if (opts?.checkSources && opts.sourceIdIndex) {
        for (const srcId of sources) {
          if (!opts.sourceIdIndex.has(srcId as string)) {
            warnings.push(`Source ID "${srcId}" not found in source/ documents`);
          }
        }
      }
    }
  }

  // 10. Agent refs format validation
  const agentRefs = fm.agent_refs;
  if (agentRefs !== undefined) {
    if (!Array.isArray(agentRefs)) {
      errors.push("agent_refs must be an array");
    } else {
      for (const ref of agentRefs) {
        if (!isValidAgentRef(ref as string)) {
          warnings.push(
            `agent ref "${ref}" doesn't match the expected pattern — use a rule id (e.g. R-01, T-02) or a workspace-relative artifact path (e.g. output/ai/my-initiative-agent/skills/foo/SKILL.md)`,
          );
        }
      }
    }
  }

  // 11. last_updated date format (covered by Zod regex, but extra check for custom msg)
  const lastUpdated = fm.last_updated as string | undefined;
  if (lastUpdated && !/^\d{4}-\d{2}-\d{2}$/.test(lastUpdated)) {
    errors.push(`Invalid last_updated format: "${lastUpdated}" (expected: YYYY-MM-DD)`);
  }

  // 12. Index check
  if (opts?.checkIndex && opts.indexContent !== undefined && opts.relFromWiki) {
    if (!opts.indexContent.includes(opts.relFromWiki)) {
      warnings.push(`Page not found in index.md (looked for "${opts.relFromWiki}")`);
    }
  }

  return { errors, warnings };
}
