// ── Zod schema and rules for report (RPT) frontmatter ───────────────────────
import { z } from "zod";
import { REPORT_TYPES, RESOLUTION_ACTIONS, REPORT_SEVERITIES, REPORT_ID_PATTERN } from "../../kernel/doc/constants.js";
import { toEnumTuple, collectSchemaErrors, type ValidationResult } from "./schema-shared.js";

const ReportResolutionSchema = z
  .object({
    resolved_by: z.string().min(1),
    resolved_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD format"),
    action: z.enum(toEnumTuple(RESOLUTION_ACTIONS)),
    resulting_docs: z.array(z.string()).optional(),
    note: z.string().optional(),
  })
  .strict();

export const ReportFrontmatterSchema = z
  .object({
    doc_type: z.literal("report"),
    id: z.string().regex(REPORT_ID_PATTERN, "Expected RPT-NNNN format"),
    title: z.string().min(1),
    report_type: z.enum(toEnumTuple(REPORT_TYPES)),
    // Checked against the report type's statuses in the configuration, below.
    status: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD format"),
    reporter: z.string().min(1),
    initiative: z.string().min(1),
    related_sources: z.array(z.string()).min(1, "related_sources must contain at least one source ID"),
    severity: z.enum(toEnumTuple(REPORT_SEVERITIES)).optional(),
    resolution: ReportResolutionSchema.optional(),
    // A declined report is `resolved` with action `no-action-needed` and the reason in
    // `note`; the old `rejection` block is an error, not ignored.
    rejection: z
      .undefined({ error: "retired — resolve the report with action no-action-needed and the reason in note" })
      .optional(),
    // `links` is not a report field, in any shape. A report names the documents it
    // concerns in `related_sources` (required, min 1, and every id must resolve) —
    // that is the field the graph builder reads for reports, and the only one.
    //
    // Rejecting the key outright rather than accepting the flat array is deliberate.
    // The schema is `.passthrough()`, so before this rule a `links:` block on a report
    // was silently ignored: the author gets no error, the ids are never checked, and
    // nothing is ever traversed. Declaring `links` as a valid alternative would give
    // reports two reference fields with different guarantees. `z.undefined().optional()`
    // accepts an absent key and rejects a present one whatever its shape — flat array, the
    // retired typed map, scalar, or null — always with the field named. Without
    // `.optional()`, zod 4.6 requires the key to be present.
    links: z
      .undefined({
        error: "not applicable to reports — a report names the documents it concerns in related_sources, not links",
      })
      .optional(),
  })
  .passthrough();

export const REPORT_REQUIRED_FIELDS = [
  "doc_type",
  "id",
  "title",
  "report_type",
  "status",
  "date",
  "reporter",
  "initiative",
  "related_sources",
] as const;

export interface ReportValidationOpts {
  validInitiatives?: string[];
  sourceIdIndex?: Set<string>;
  /** The report type's statuses from the configuration. */
  statuses?: string[];
}

export function validateReportFrontmatter(
  data: Record<string, unknown>,
  opts?: ReportValidationOpts,
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Parse with report schema
  const result = ReportFrontmatterSchema.safeParse(data);

  if (!result.success) {
    errors.push(
      ...collectSchemaErrors(result.error.issues, data, (issue, path, present) => {
        if (issue.code === "too_small" && path === "related_sources") {
          return "related_sources must contain at least one source ID";
        }
        // Absent required field. A present-but-malformed one (e.g. a bad RPT id)
        // falls through to its format message below.
        if (REPORT_REQUIRED_FIELDS.includes(path as (typeof REPORT_REQUIRED_FIELDS)[number]) && !present) {
          return `Missing required field: ${path}`;
        }
        if (path === "date") return "Invalid date format (expected YYYY-MM-DD)";
        return `${path}: ${issue.message}`;
      }),
    );
    if (!data.doc_type) return { errors, warnings };
  }

  const fm = result.success ? result.data : data;
  const status = fm.status as string | undefined;
  const initiative = fm.initiative as string | undefined;

  // 2. Initiative validity
  if (
    initiative &&
    initiative !== "cross-initiative" &&
    opts?.validInitiatives &&
    !opts.validInitiatives.includes(initiative)
  ) {
    warnings.push(
      `Non-standard initiative: "${initiative}" (expected: ${opts.validInitiatives.join(", ")} or "cross-initiative")`,
    );
  }

  // 3. Resolved requires resolution block
  if (status === "resolved" && !fm.resolution) {
    errors.push('Status is "resolved" but resolution block is missing');
  }

  // 4. The status is one the report type declares
  if (status && opts?.statuses && !opts.statuses.includes(status)) {
    errors.push(`Invalid status "${status}" (expected: ${opts.statuses.join(", ")})`);
  }

  // 5. Resolution block should not exist on non-resolved reports
  if (status !== "resolved" && fm.resolution) {
    warnings.push('resolution block present but status is not "resolved"');
  }

  // 7. Validate related_sources resolve to existing documents
  const relatedSources = fm.related_sources;
  if (Array.isArray(relatedSources) && opts?.sourceIdIndex) {
    for (const srcId of relatedSources) {
      if (!opts.sourceIdIndex.has(srcId as string)) {
        errors.push(`related_sources ID "${srcId}" not found in source documents`);
      }
    }
  }

  return { errors, warnings };
}
