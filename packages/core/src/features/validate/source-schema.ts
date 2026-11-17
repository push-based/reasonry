// ── Zod schema and rules for source (decision / question / evidence / context) frontmatter ──
import { z } from "zod";
import { REQUIRED_FIELDS, TAGS_REQUIRED_TYPES, expectedIdPrefix, escapeForRegex } from "../../kernel/doc/constants.js";
import type { Engine } from "../../kernel/engine.js";
import { initialStatus, isLive, statusNames, typeBlock, typeNames } from "../../kernel/config/types.js";
import { collectSchemaErrors, type ValidationResult } from "./schema-shared.js";
import { validateReportFrontmatter } from "./report-schema.js";

// ── Tag schema ──────────────────────────────────────────────────────────────
// Tags are validated semantically against the per-initiative vocabulary inside
// validateSourceFrontmatter; the parse layer only checks the shape (string[]).

// ── Link schema ─────────────────────────────────────────────────────────────

// Exactly one shape is valid:
//   links: [ID, ID]   — flat, untyped
// The typed map (`links: { related: [ID], ... }`) is a schema ERROR: it was the
// pre-migration shape and every corpus has been converted. A non-string entry is
// also an error — an object in a link array must fail here, not surface later as
// a "[object Object]" xref failure.
const LinksSchema = z.array(z.string()).optional();

// ── Base frontmatter (common required fields) ───────────────────────────────

const ProvenanceSchema = z
  .object({
    original_id: z.string().min(1),
    original_initiative: z.string().min(1),
    relocated_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD format"),
    reason: z.string().min(1),
    history: z.string().optional(),
  })
  .strict();

export const BaseFrontmatterSchema = z
  .object({
    doc_type: z.string().min(1),
    id: z.string().min(1),
    title: z.string().min(1),
    summary: z.string().optional(),
    status: z.string().min(1),
    initiative: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD format"),
    tags: z.array(z.string()).optional(),
    owners: z.array(z.string()).optional(),
    reviewers: z.array(z.string()).optional(),
    // The sole supersession field: documents that replaced / absorbed / partly overtook
    // this one (it also absorbs the old supersedes/absorbs/absorbed_by/
    // partially_superseded_by link types).
    succeeded_by: z.array(z.string()).optional(),
    // Promoted out of the `links` map to top-level fields. `resolves` is forward-side
    // (the settling doc points at what it settled); `refined_by` stays loser-side.
    resolves: z.array(z.string()).optional(),
    refined_by: z.array(z.string()).optional(),
    // Alternate search terms / keywords (Q-KI-0007) — cross-vocabulary recall aids,
    // folded into the indexed body at index time (not a native search field).
    aliases: z.array(z.string()).optional(),
    // The outside condition an accepted decision waits on, so a sweep can list the decisions to
    // check without reading every body.
    waits_on: z.string().min(1).optional(),
    provenance: ProvenanceSchema.optional(),
    links: LinksSchema,
  })
  .passthrough();

/**
 * Every key `BaseFrontmatterSchema` declares. The schema stays `.passthrough()` so an
 * unknown key never hard-fails a parse — but silence is how the retired `superseded_by`
 * scalar survived a whole migration as dead metadata nobody was told about. Rule 11 in
 * validateSourceFrontmatter checks against this set instead.
 */
const KNOWN_SOURCE_FIELDS: ReadonlySet<string> = new Set([
  "doc_type",
  "id",
  "title",
  "summary",
  "status",
  "initiative",
  "date",
  "tags",
  "owners",
  "reviewers",
  "succeeded_by",
  "resolves",
  "refined_by",
  "aliases",
  "waits_on",
  "provenance",
  "links",
  // Attached JSON files (Q-KI-0038); shape and resolution are checked by the
  // attachments helper from the source core, not here, because reports short-circuit
  // before any rule runs.
  "attachments",
]);

/**
 * Keys the link-schema simplification retired, mapped to what replaced them. These are
 * errors rather than warnings: they are not unrecognised, they are known-dead, and a
 * document carrying one is asserting a relationship nothing reads.
 */
const RETIRED_SOURCE_FIELDS: Readonly<Record<string, string>> = {
  superseded_by: "succeeded_by (array)",
  supersedes: "the successor's `succeeded_by`",
  partially_superseded_by: "succeeded_by (status stays live for a partial supersession)",
  absorbs: "the absorbed document's `succeeded_by`",
  absorbed_by: "succeeded_by",
  resolved_by: "the settling document's `resolves`",
  related: "links",
  evidence: "links (the target's own doc_type says it is evidence)",
  depends_on: "links",
  adr_prefix: "`prefix` in the initiative's initiative.json",
};

export function validateSourceFrontmatter(
  engine: Engine,
  data: Record<string, unknown>,
  _filePath: string,
  opts?: {
    validInitiatives?: string[];
    sourceIdIndex?: Set<string>;
    /** The body carries a "> ⚠️ **Superseded** on DATE: reason" banner. */
    supersededBanner?: boolean;
  },
): ValidationResult {
  // Delegate to report-specific validation for report documents
  if (data.doc_type === "report") {
    return validateReportFrontmatter(data, {
      validInitiatives: opts?.validInitiatives,
      sourceIdIndex: opts?.sourceIdIndex,
      statuses: statusNames(engine.config, "report"),
    });
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Parse with base schema
  const result = BaseFrontmatterSchema.safeParse(data);

  if (!result.success) {
    // "Missing required field" only when the field is actually absent; a
    // present-but-malformed required field falls through to its format message.
    errors.push(
      ...collectSchemaErrors(result.error.issues, data, (issue, path, present) => {
        if (REQUIRED_FIELDS.includes(path as (typeof REQUIRED_FIELDS)[number]) && !present) {
          return `Missing required field: ${path}`;
        }
        if (path === "date") return `Invalid date format (expected YYYY-MM-DD)`;
        return `${path}: ${issue.message}`;
      }),
    );
    // If doc_type is missing, we can't do further checks
    if (!data.doc_type) return { errors, warnings };
  }

  const fm = result.success ? result.data : data;
  const docType = fm.doc_type as string;
  const status = fm.status as string | undefined;
  const initiative = fm.initiative as string | undefined;
  const tags = fm.tags as string[] | undefined;
  const initLoad = initiative ? engine.manifest(initiative) : null;
  const initCfg = initLoad?.config ?? null;

  // 2. doc_type validity: a type the configuration declares
  if (!typeBlock(engine.config, docType)) {
    errors.push(
      `doc_type: Invalid option: expected one of ${typeNames(engine.config)
        .map(t => `"${t}"`)
        .join("|")}`,
    );
  }

  // 3. initiative validity
  if (initiative && opts?.validInitiatives && !opts.validInitiatives.includes(initiative)) {
    warnings.push(`Non-standard initiative: "${initiative}" (expected: ${opts.validInitiatives.join(", ")})`);
  }

  // 4. status validity (the type's own statuses, from its configuration block)
  if (status && typeBlock(engine.config, docType)) {
    const validStatuses = statusNames(engine.config, docType);
    if (!validStatuses.includes(status)) {
      errors.push(`Invalid status "${status}" (expected: ${validStatuses.join(", ")})`);
    }
  }

  // 5. Tags validation (for decision, open question, evidence document) — against the initiative's own vocabulary.
  if ((TAGS_REQUIRED_TYPES as readonly string[]).includes(docType)) {
    if (!tags) {
      warnings.push(`Missing tags block (recommended for ${docType})`);
    } else if (!Array.isArray(tags)) {
      errors.push("tags must be a flat array");
    } else if (initLoad?.state === "invalid") {
      // A present-but-corrupt manifest degrades to an empty vocab. Rather than
      // silently leave the tag gate off (Q-KI-0009 Option B), surface it: the
      // manifest, not this document, is the thing to fix.
      errors.push(
        `initiative "${initiative}" manifest (initiative.json) is invalid — tag vocabulary unavailable, tags cannot be validated (${initLoad.diagnostics.join("; ")})`,
      );
    } else {
      const vocab = initCfg?.tags ?? [];
      // Enforce only when the initiative declares a vocabulary; an initiative with
      // no manifest is left unconstrained rather than rejecting every tag.
      if (vocab.length) {
        for (const t of tags) {
          if (!vocab.includes(t)) {
            errors.push(`Invalid tag "${t}" for initiative "${initiative}" (allowed: ${vocab.join(", ")})`);
          }
        }
      }
    }
  }

  // 6. Provenance completeness (Q-KI-0008) — when an initiative declares any
  // provenance/* tag in its vocabulary, every source doc of a tagged type should carry
  // one so the trust facet stays queryable. Keyed off the reserved `provenance/` prefix,
  // so no separate config flag is needed. Warning only — backfill is incremental.
  if ((TAGS_REQUIRED_TYPES as readonly string[]).includes(docType)) {
    const provenanceEnabled = (initCfg?.tags ?? []).some(t => t.startsWith("provenance/"));
    if (provenanceEnabled) {
      const hasProvenance = Array.isArray(tags) && tags.some(t => t.startsWith("provenance/"));
      if (!hasProvenance) {
        warnings.push(`Missing provenance/* tag (initiative "${initiative}" declares a provenance vocabulary)`);
      }
    }
  }

  // 7. Superseded names a successor in a non-empty `succeeded_by`, or explains in a body
  // banner why nothing replaces it. The banner half needs the body, so the
  // source core checks it; here a missing successor is only an error without the body.
  const succeededBy = fm.succeeded_by;
  const hasSucceededBy = Array.isArray(succeededBy) && succeededBy.length > 0;
  if (status === "superseded" && !hasSucceededBy && !opts?.supersededBanner) {
    errors.push(
      'Status is "superseded" but succeeded_by is missing; name the successor, or add a "> ⚠️ **Superseded** on DATE: reason" banner',
    );
  }

  // 8. owners/reviewers warnings for non-draft
  if (
    (TAGS_REQUIRED_TYPES as readonly string[]).includes(docType) &&
    status !== initialStatus(engine.config, docType)
  ) {
    const owners = fm.owners as string[] | undefined;
    const reviewers = fm.reviewers as string[] | undefined;
    if (!owners || (Array.isArray(owners) && owners.length === 0)) {
      warnings.push("No owners specified (non-draft document)");
    }
    if (!reviewers || (Array.isArray(reviewers) && reviewers.length === 0)) {
      warnings.push("No reviewers specified (non-draft document)");
    }
  }

  // 9. links block. Only a genuinely absent block warns. `links: []` is
  // "present but empty" and must stay quiet — it is what the scaffold templates
  // emit, so a truthiness test alone would be a trap waiting for the next refactor.
  if (fm.links === undefined || fm.links === null) {
    warnings.push("Missing links block");
  }

  // 10. recommended frontmatter fields, per the initiative's manifest (`recommends`)
  if ((TAGS_REQUIRED_TYPES as readonly string[]).includes(docType) && initCfg) {
    for (const field of initCfg.recommends ?? []) {
      if (!fm[field]) {
        warnings.push(`Missing ${field} (recommended for ${initiative})`);
      }
    }
  }

  // 11. non-conventional keys. The schema is `.passthrough()`, so without this an
  // undeclared key is invisible — which is exactly how the retired `superseded_by`
  // scalar sat in the schema as dead metadata through an entire migration. A RETIRED
  // key is an error (it is known-dead and asserts a relationship nothing reads); any
  // other unrecognised key is a warning, since a deployment may legitimately carry a
  // field this template does not know about.
  for (const key of Object.keys(fm)) {
    if (KNOWN_SOURCE_FIELDS.has(key)) continue;
    const replacement = RETIRED_SOURCE_FIELDS[key];
    if (replacement) {
      errors.push(`Retired field "${key}" — migrate it to ${replacement}`);
    } else {
      warnings.push(`Non-conventional field "${key}" (not in the document schema)`);
    }
  }

  // 11b. `waits_on` belongs on a decision in force: on any other document nothing checks it.
  const waitStatus = typeof fm.status === "string" ? fm.status : "";
  if (fm.waits_on !== undefined && (docType !== "decision" || !isLive(engine.config, docType, waitStatus))) {
    warnings.push(`waits_on is read only on a live decision (this ${docType} is "${waitStatus}")`);
  }

  // 12. ID prefix must match the initiative's prefix and the type's ID start — the shape
  // scaffold mints (START-PREFIX-NNNN). Applies only to decision/question/evidence: charter/context/
  // plan carry named ids and reports have their own validator. Skipped when the manifest
  // is absent or invalid, which validate reports on its own.
  const idStart = typeBlock(engine.config, docType)?.id.start;
  if ((TAGS_REQUIRED_TYPES as readonly string[]).includes(docType) && initCfg && idStart) {
    const idStr = fm.id as string | undefined;
    const expected = expectedIdPrefix(idStart, initCfg.prefix);
    if (idStr && !new RegExp(`^${escapeForRegex(expected)}-\\d+$`).test(idStr)) {
      errors.push(`Invalid id "${idStr}" for initiative "${initiative}" (expected: ${expected}-NNNN)`);
    }
  }

  return { errors, warnings };
}
