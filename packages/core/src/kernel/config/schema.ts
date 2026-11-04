import { z } from "zod";

/**
 * FlexSearch field configuration.
 */
export const FieldConfigSchema = z.strictObject({
  field: z.string(),
  tokenize: z.enum(["strict", "forward", "reverse", "full"]),
  resolution: z.number().min(1).max(9),
});

/**
 * FlexSearch context search options for proximity scoring.
 */
export const ContextConfigSchema = z.strictObject({
  depth: z.number().min(0).max(5),
  resolution: z.number().min(1).max(9),
  bidirectional: z.boolean(),
});

/**
 * FlexSearch search configuration.
 */
export const SearchConfigSchema = z.strictObject({
  // Full-text indexed fields with per-field tokenization and resolution.
  // NOTE: `status` is intentionally NOT indexed as full text — it is a filter +
  // stored field only (see tagFields/storeFields below). Every document carries a
  // status, so indexing it as text adds noise without improving relevance.
  fields: z.array(FieldConfigSchema),
  // Native tag filters (indexed, not post-filter)
  tagFields: z.array(z.string()),
  // Fields stored in results (not indexed)
  storeFields: z.array(z.string()),
  // Encoder preset for fuzzy phonetic matching
  encoder: z.enum(["Exact", "Default", "Normalize", "LatinBalance", "LatinAdvanced", "LatinExtra", "LatinSoundex"]),
  // Context search for proximity scoring
  context: ContextConfigSchema,
  // Cache size (number of queries to cache, false to disable)
  cache: z.union([z.boolean(), z.number()]),
  // Return suggestions when no exact match found
  suggest: z.boolean(),
  // Score multiplier for a document whose status is not live (see the type blocks):
  // 1 = no penalty, 0.1 = heavy penalty (score × 0.1).
  retiredPenalty: z.number().min(0).max(1),
  // Minimum score threshold — results below this score are dropped from output
  minScore: z.number().min(0),
  // Share of the final relevance score contributed by the whole-query cross-field pass;
  // the remainder (1 - this) comes from the IDF-weighted per-term pass. Both passes are
  // max-normalized before blending, so this is a true 0..1 split.
  //
  // 1.0 disables the IDF pass and restores the pre-IDF scoring formula — though not the
  // pre-IDF results exactly, since the candidate pool widened in the same change. Lower
  // values weight term rarity more heavily: a query whose only overlap with a document is
  // corpus-wide vocabulary ("work", "time", "tool") scores near zero on the IDF pass,
  // which is what stops it outranking a document sharing a rare term.
  wholeQueryWeight: z.number().min(0).max(1),
});

export const RootsSchema = z.strictObject({
  source: z.string(),
  wiki: z.string(),
});

/**
 * The machine-checkable half of a doc type's body template: what `validate --target
 * source` reads. The workspace configuration holds the values.
 *
 * Everything derived from this is reported as a WARNING, never an error. A body-shape
 * rule is a heuristic over prose, and the mechanical tier must not block a document on
 * a judgement it cannot make. `strict: true` is the caller's opt-in to treat them as
 * blocking. See engine/template-conformance.ts.
 *
 * Thresholds are calibrated, not chosen: each fires on the tail of an existing corpus
 * rather than on its middle. A check that fires on most documents reports nothing.
 */
export const TemplateContractSchema = z.strictObject({
  /** H2 headings the body must carry. Matched case-insensitively, after aliasing. */
  required: z.array(z.string()),
  /** H2 headings the body may carry. Only consulted when `flagUnknown` is true. */
  optional: z.array(z.string()),
  /**
   * Accepted spellings of a canonical heading: authored form → canonical name.
   * A heading reached through an alias satisfies its canonical entry silently —
   * an alias records that two spellings are both legitimate, not that one is wrong.
   */
  aliases: z.record(z.string(), z.string()),
  /**
   * Warn on an H2 outside `required ∪ optional ∪ aliases`.
   *
   * On for the decision-bearing types, whose section shape IS the contract a reader
   * relies on. Off for evidence, whose headings follow the measurement rather than a
   * fixed form — an EVID's shape is set by what was measured, and flagging that would
   * spend the check's credibility on documents doing nothing wrong.
   */
  flagUnknown: z.boolean(),
  /**
   * Hard ceiling on total file lines. Above it, split the document or move the
   * argument out (to an RFC) or the measurement out (to an EVID). This is the ceiling, not the budget — the
   * per-decision-kind budgets stay a review-time judgement in the body guides.
   */
  maxLines: z.number().int().positive().optional(),
  /**
   * Cap on words in the frontmatter `summary`. Unset in every shipped contract.
   *
   * A word cap was measured and dropped: at 60 words it fired on 77% of an existing
   * corpus and produced 84% of all warnings, burying the structural findings. It also
   * punishes the wrong thing — `summary` is FlexSearch-indexed and is what
   * `list_documents` returns, so length there buys retrieval, and a dense single
   * sentence is not the defect. `summaryMaxSentences` catches the actual defect (a
   * summary written as an abstract) at a quarter of the noise. Kept as a knob for a
   * deployment that wants it.
   */
  summaryMaxWords: z.number().int().positive().optional(),
  /** Cap on sentences in the frontmatter `summary`. The summary-length check that ships. */
  summaryMaxSentences: z.number().int().positive().optional(),
  /**
   * Canonical section names whose prose must not pose a question. A Decision section
   * that asks rather than states is the mechanically decidable half of "reads like a
   * decision, not an essay"; Open Questions is where a question belongs.
   */
  noQuestionsIn: z.array(z.string()),
});

export type TemplateContract = z.infer<typeof TemplateContractSchema>;

/** A status a type's documents can hold. A live status is one a reader can act on. */
export const StatusSchema = z.strictObject({
  name: z.string().min(1),
  live: z.boolean(),
});

/**
 * How a type's IDs are formed. `numbered`: START-PREFIX-NNNN, PREFIX being the
 * initiative's. `named`: START-NAME. `fixed`: START alone, one per initiative.
 */
export const IdRuleSchema = z.strictObject({
  start: z.string().regex(/^[A-Z][A-Z0-9]*$/, "Expected upper-case letters and digits"),
  form: z.enum(["numbered", "named", "fixed"]),
});

/**
 * One document type (decision 82). The roles in ROLES carry engine behaviour and must be
 * present; any other type is the workspace's own. `folder` is the type's folder inside an
 * initiative; a type without one lives outside initiatives (reports, in the reports root).
 * The first status is the one a new document starts in.
 */
export const TypeBlockSchema = z.strictObject({
  label: z.string().min(1),
  id: IdRuleSchema,
  folder: z.string().min(1).optional(),
  statuses: z.array(StatusSchema).min(1),
  template: TemplateContractSchema.optional(),
});

export type TypeBlock = z.infer<typeof TypeBlockSchema>;

/** The types whose meaning the engine knows: decision, question, evidence, and signal. */
export const ROLES = ["adr", "rfc", "evidence", "report"] as const;

/**
 * Status names the engine acts on, so a workspace can't rename them. A superseded decision or
 * evidence takes a successor or a banner and counts as stale in search and links; a resolved
 * report takes a resolution block. Other types can use the names, and then get the behavior.
 */
const FIXED_STATUS: Record<string, { name: string; why: string }> = {
  adr: { name: "superseded", why: "the engine reads it for successors, banners, and stale links" },
  evidence: { name: "superseded", why: "the engine reads it for successors, banners, and stale links" },
  report: { name: "resolved", why: "the engine reads it for the resolution block" },
};

export const TypesSchema = z.record(z.string(), TypeBlockSchema).superRefine((types, ctx) => {
  for (const role of ROLES) {
    if (!types[role]) ctx.addIssue({ code: "custom", path: [role], message: `The ${role} type is required` });
  }
  for (const [name, block] of Object.entries(types)) {
    if (name === "report" && block.folder !== undefined) {
      ctx.addIssue({ code: "custom", path: [name, "folder"], message: "Reports live outside initiatives" });
    }
    if (name !== "report" && block.folder === undefined) {
      ctx.addIssue({
        code: "custom",
        path: [name, "folder"],
        message: "Expected the type's folder inside an initiative",
      });
    }
    const names = block.statuses.map(st => st.name);
    const dup = names.find((n, i) => names.indexOf(n) !== i);
    if (dup) ctx.addIssue({ code: "custom", path: [name, "statuses"], message: `Status "${dup}" appears twice` });
    const fixed = FIXED_STATUS[name];
    if (fixed && !names.includes(fixed.name)) {
      ctx.addIssue({
        code: "custom",
        path: [name, "statuses"],
        message: `Expected a "${fixed.name}" status: ${fixed.why}`,
      });
    }
  }
});

/**
 * One type of wiki page (decision 54). A page of the type lives in `folder` under the
 * wiki root, or is named `file` inside an initiative's folder, and its `intent` is the
 * default the page's own `intent` is checked against.
 */
export const WikiTypeSchema = z.strictObject({
  folder: z.string().min(1).optional(),
  file: z.string().min(1).optional(),
  intent: z.string().min(1),
});

/** The wiki: an Open Knowledge Format v0.2 bundle whose concept `type`s are listed here. */
export const WikiConfigSchema = z.strictObject({
  types: z.record(z.string(), WikiTypeSchema),
});

/** The contract version this engine reads. `docs-mcp migrate` brings older workspaces up to it. */
export const CONFIG_VERSION = 1;

/**
 * The workspace configuration, docs-mcp.config.json. Every field is required and unknown
 * fields are errors: the values live in the workspace (a copy of the preset in
 * examples/default/), never in this schema.
 */
export const DocsMcpConfigSchema = z.strictObject({
  $schema: z.string().optional(),
  version: z.literal(CONFIG_VERSION),
  roots: RootsSchema,
  types: TypesSchema,
  wiki: WikiConfigSchema,
  search: SearchConfigSchema,
});

export type DocsMcpConfig = z.infer<typeof DocsMcpConfigSchema>;
export type SearchConfig = z.infer<typeof SearchConfigSchema>;

/**
 * Per-initiative manifest: source/initiatives/<slug>/initiative.json (decision 9). Holds
 * what varies by initiative: its name, its ID prefix, the work it governs, its tag
 * vocabulary, recommended frontmatter fields, and its hook module. A folder under the source root is an
 * initiative exactly when it holds this file. `slug` is injected by the loader from the
 * directory name (not stored in the file).
 */
export const InitiativeConfigSchema = z.strictObject({
  slug: z.string(),
  name: z.string().min(1).optional(),
  // The initiative's part of every numbered ID: "VT" in ADR-VT-0001 and RFC-VT-0003.
  prefix: z.string().regex(/^[A-Z][A-Z0-9]*$/, "Expected upper-case letters and digits, such as VT"),
  // One phrase on which work needs the knowledge base: the domain of the KB-01 rule that
  // get_activation hands to consumers (decision 58).
  domain: z.string().min(1),
  tags: z.array(z.string()),
  recommends: z.array(z.string()),
  // Path of this initiative's hook module (validate / parse per doc_type), relative to
  // the initiative directory. Loaded by the host, never by this schema (RFC-KI-0038).
  hooks: z.string().min(1).optional(),
});

export type InitiativeConfig = z.infer<typeof InitiativeConfigSchema>;

/** Top-level keys a manifest may hold. `slug` is injected by the loader, never authored. */
export const INITIATIVE_CONFIG_KNOWN_KEYS = [
  "slug",
  "name",
  "prefix",
  "domain",
  "tags",
  "recommends",
  "hooks",
] as const;
