// ── Zod schema and rules for wiki page frontmatter ──────────────────────────
//
// A wiki page is a concept of an Open Knowledge Format v0.3 bundle: `type`
// names the kind of page, `sources` lists the documents it rests on as `{ id, resource }`
// entries, and `generated` records when and by whom it was derived. OKF lets a page carry
// further keys, so the schema passes them through.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import type { Engine } from "../../kernel/engine.js";
import { WIKI_REQUIRED_FIELDS } from "../../kernel/doc/constants.js";
import { collectSchemaErrors, type ValidationResult } from "./schema-shared.js";

/**
 * An ISO 8601 date-time with an explicit offset. OKF v0.3 also reads a date alone, but the
 * engine compares `generated.at` with a source's last change, so a page states the time.
 */
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export const WikiFrontmatterSchema = z
  .object({
    type: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().min(1),
    initiative: z.string().min(1),
    intent: z.string().min(1).optional(),
    sources: z
      .array(z.strictObject({ id: z.string().min(1), resource: z.string().min(1) }))
      .min(1, "sources must not be empty — every wiki page needs at least one source"),
    generated: z.strictObject({
      at: z.string().regex(DATE_TIME, "Expected an ISO 8601 date-time with an offset, such as 2026-11-04T10:00:00Z"),
      by: z.string().min(1),
    }),
  })
  .passthrough();

export interface WikiValidationOpts {
  parentDir?: string;
  fileName?: string;
  /** The page's directory, absolute: a `resource` without a leading `/` resolves from it. */
  fileDir?: string;
  validInitiatives?: string[];
  checkSources?: boolean;
  sourceIdIndex?: Set<string>;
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
    errors.push(
      ...collectSchemaErrors(result.error.issues, data, (issue, path, present) => {
        if (WIKI_REQUIRED_FIELDS.includes(path as (typeof WIKI_REQUIRED_FIELDS)[number]) && !present) {
          return `Missing required field: ${path}`;
        }
        if (issue.code === "too_small" && path === "sources") {
          return "sources must not be empty — every wiki page needs at least one source";
        }
        return `${path}: ${issue.message}`;
      }),
    );
  }

  const fm = result.success ? result.data : data;
  const initiative = fm.initiative as string | undefined;
  const type = fm.type as string | undefined;
  const intent = fm.intent as string | undefined;
  const types = engine.config.wiki.types;
  const block = type ? types[type] : undefined;

  // 2. Initiative validity
  if (initiative && opts?.validInitiatives && !opts.validInitiatives.includes(initiative)) {
    warnings.push(`Non-standard initiative: "${initiative}" (expected: ${opts.validInitiatives.join(", ")})`);
  }

  // 3. Type validity: one of the wiki types the configuration declares
  if (type && !block) {
    errors.push(`Invalid type: "${type}" (expected: ${Object.keys(types).join(", ")})`);
  }

  // 4. Intent matches the type's default
  if (block && intent && intent !== block.intent) {
    warnings.push(`Intent "${intent}" differs from type default "${block.intent}" for type "${type}"`);
  }

  // 5. Type matches directory or file name
  if (block?.folder && opts?.parentDir && opts.parentDir !== block.folder) {
    errors.push(`Type "${type}" expects directory "${block.folder}/" but file is in "${opts.parentDir}/"`);
  }
  if (block?.file && opts?.fileName && opts.fileName !== block.file) {
    errors.push(`A "${type}" page must be named "${block.file}" (got "${opts.fileName}")`);
  }

  // 6. Sources: ID format, duplicates, resolution
  const sources = Array.isArray(fm.sources) ? (fm.sources as Array<{ id?: unknown }>) : [];
  const ids = sources.map(s => s?.id).filter((id): id is string => typeof id === "string");
  for (const srcId of ids) {
    if (!engine.idPatterns().wikiSource.some(p => p.test(srcId))) {
      errors.push(
        `Invalid source ID format: "${srcId}" (expected a numbered ID such as DEC-{prefix}-NNNN, or {slug}/CHARTER, {slug}/CONTEXT-NAME, {slug}/PLAN-NAME)`,
      );
    }
  }
  const seen = new Set<string>();
  for (const srcId of ids) {
    if (seen.has(srcId)) warnings.push(`Duplicate source ID: "${srcId}"`);
    seen.add(srcId);
  }
  if (opts?.checkSources && opts.sourceIdIndex) {
    for (const srcId of ids) {
      if (!opts.sourceIdIndex.has(srcId)) warnings.push(`Source ID "${srcId}" not found in source/ documents`);
    }
  }
  // `resource` is an OKF path field (v0.3 §6): a leading `/` resolves from the wiki root,
  // any other path from the page's directory, and a URL names nothing on disk. A moved or
  // renamed source leaves the path pointing at nothing even when the ID still resolves.
  const wikiRoot = engine.wikiRoot();
  if (opts?.checkSources && opts.fileDir && wikiRoot) {
    for (const src of sources as Array<{ id?: unknown; resource?: unknown }>) {
      if (typeof src?.resource !== "string" || !src.resource) continue;
      if (/^[a-z][a-z0-9+.-]*:/i.test(src.resource)) continue;
      const path = src.resource.startsWith("/") ? join(wikiRoot, src.resource) : resolve(opts.fileDir, src.resource);
      if (!existsSync(path)) {
        warnings.push(`Source "${String(src.id)}" resource not found: ${src.resource}`);
      }
    }
  }

  return { errors, warnings };
}
