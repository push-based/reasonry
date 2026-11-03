import { z } from "zod";

/**
 * FlexSearch field configuration.
 */
export const FieldConfigSchema = z.object({
  field: z.string(),
  tokenize: z.enum(["strict", "forward", "reverse", "full"]).default("forward"),
  resolution: z.number().min(1).max(9).default(5),
});

/**
 * FlexSearch context search options for proximity scoring.
 */
export const ContextConfigSchema = z.object({
  depth: z.number().min(0).max(5).default(2),
  resolution: z.number().min(1).max(9).default(5),
  bidirectional: z.boolean().default(true),
});

/**
 * Status-based score penalty configuration.
 * Multiplier applied to the raw score for documents with these statuses.
 * 1.0 = no penalty, 0.1 = heavy penalty (score × 0.1).
 */
export const StatusPenaltiesSchema = z.record(z.string(), z.number().min(0).max(1)).default({
  archived: 0.1,
  superseded: 0.1,
  rejected: 0.1,
});

/**
 * FlexSearch search configuration.
 */
export const SearchConfigSchema = z.object({
  // Full-text indexed fields with per-field tokenization and resolution.
  // NOTE: `status` is intentionally NOT indexed as full text — it is a filter +
  // stored field only (see tagFields/storeFields below). Every document carries a
  // status, so indexing it as text adds noise without improving relevance. Keep
  // this default in sync with docs-mcp.config.json (guarded by config-drift.test.ts).
  fields: z.array(FieldConfigSchema).default([
    { field: "title", tokenize: "forward", resolution: 9 },
    { field: "id", tokenize: "strict", resolution: 5 },
    { field: "summary", tokenize: "forward", resolution: 7 },
    { field: "body", tokenize: "forward", resolution: 3 },
  ]),
  // Native tag filters (indexed, not post-filter)
  tagFields: z.array(z.string()).default(["initiative", "doc_type", "status", "provenance"]),
  // Fields stored in results (not indexed)
  storeFields: z.array(z.string()).default(["title", "status", "initiative", "tags", "summary"]),
  // Encoder preset for fuzzy phonetic matching
  encoder: z
    .enum(["Exact", "Default", "Normalize", "LatinBalance", "LatinAdvanced", "LatinExtra", "LatinSoundex"])
    .default("LatinBalance"),
  // Context search for proximity scoring
  context: ContextConfigSchema.default(() => ContextConfigSchema.parse({})),
  // Cache size (number of queries to cache, false to disable)
  cache: z.union([z.boolean(), z.number()]).default(100),
  // Return suggestions when no exact match found
  suggest: z.boolean().default(true),
  // Status-based score penalties (multipliers for archived/superseded/rejected docs)
  statusPenalties: StatusPenaltiesSchema,
  // Minimum score threshold — results below this score are dropped from output
  minScore: z.number().min(0).default(0.15),
  // Share of the final relevance score contributed by the whole-query cross-field pass;
  // the remainder (1 - this) comes from the IDF-weighted per-term pass. Both passes are
  // max-normalized before blending, so this is a true 0..1 split.
  //
  // 1.0 disables the IDF pass and restores the pre-IDF scoring formula — though not the
  // pre-IDF results exactly, since the candidate pool widened in the same change. Lower
  // values weight term rarity more heavily: a query whose only overlap with a document is
  // corpus-wide vocabulary ("work", "time", "tool") scores near zero on the IDF pass,
  // which is what stops it outranking a document sharing a rare term.
  wholeQueryWeight: z.number().min(0).max(1).default(0.5),
});

export const RootsSchema = z.object({
  source: z.string().default("source/initiatives"),
  wiki: z.string().default("wiki"),
});

export const DocumentsSchema = z.object({
  types: z.array(z.string()).default(["adr", "rfc", "evidence", "charter", "context", "plan", "report"]),
  // One name per state. `pending` (a second spelling of `proposed`) and `acknowledged`
  // (a report state carrying no field and always skippable) were removed — see the
  // comments on STATUS_FOLDERS and REPORT_STATUSES in lib/schema.ts.
  validStatuses: z
    .array(z.string())
    .default([
      "draft",
      "proposed",
      "accepted",
      "rejected",
      "superseded",
      "blocked",
      "archived",
      "open",
      "resolved",
      "documented",
      "active",
    ]),
  // NOTE: tag vocabularies are per-initiative, not global — see InitiativeConfigSchema
  // and source/initiatives/<slug>/initiative.json. Types and statuses stay global.
  // There is no `links` vocabulary: `links` is a flat, untyped list of IDs.
});

/**
 * The machine-checkable half of a doc type's body template.
 *
 * The files under `.claude/skills/maintain-source/assets/*-template.md` are the
 * human-readable form; this is what `validate --target source` reads. The two must
 * describe the same shape — `template-conformance.test.ts` checks that every `required`
 * heading below actually appears in the matching template file.
 *
 * Everything derived from this is reported as a WARNING, never an error. A body-shape
 * rule is a heuristic over prose, and the mechanical tier must not block a document on
 * a judgement it cannot make. `strict: true` is the caller's opt-in to treat them as
 * blocking. See engine/template-conformance.ts.
 *
 * Thresholds are calibrated, not chosen: each fires on the tail of an existing corpus
 * rather than on its middle. A check that fires on most documents reports nothing.
 */
export const TemplateContractSchema = z.object({
  /** H2 headings the body must carry. Matched case-insensitively, after aliasing. */
  required: z.array(z.string()).default([]),
  /** H2 headings the body may carry. Only consulted when `flagUnknown` is true. */
  optional: z.array(z.string()).default([]),
  /**
   * Accepted spellings of a canonical heading: authored form → canonical name.
   * A heading reached through an alias satisfies its canonical entry silently —
   * an alias records that two spellings are both legitimate, not that one is wrong.
   */
  aliases: z.record(z.string(), z.string()).default({}),
  /**
   * Warn on an H2 outside `required ∪ optional ∪ aliases`.
   *
   * On for the decision-bearing types, whose section shape IS the contract a reader
   * relies on. Off for evidence, whose headings follow the measurement rather than a
   * fixed form — an EVID's shape is set by what was measured, and flagging that would
   * spend the check's credibility on documents doing nothing wrong.
   */
  flagUnknown: z.boolean().default(false),
  /**
   * Hard ceiling on total file lines. Above it, split the document or move the
   * argument out (to an RFC), the measurement out (to an EVID), or the drafting
   * history out (to the changelog). This is the ceiling, not the budget — the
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
  noQuestionsIn: z.array(z.string()).default([]),
});

export type TemplateContract = z.infer<typeof TemplateContractSchema>;

/**
 * Body-template contracts by doc_type. A type absent from this map is not checked,
 * which is why charter/context/plan/report carry no entry — their bodies are free-form
 * or (for report) already pinned by a dedicated Zod schema.
 */
export const TemplatesSchema = z.record(z.string(), TemplateContractSchema).default({
  adr: {
    required: ["Context", "Decision", "Consequences", "Alternatives Considered"],
    // `Challenge` is an established gate section that no template ever declared.
    // `Applying this`, `Status` and per-decision journal headings are deliberately
    // absent: compliance and scope belong inside the decision point they qualify.
    optional: ["Open Questions", "Links", "Challenge"],
    aliases: {},
    flagUnknown: true,
    maxLines: 250,
    summaryMaxSentences: 6,
    noQuestionsIn: ["Decision"],
  },
  rfc: {
    required: [
      "Summary",
      "Problem Statement",
      "Goals",
      "Non-Goals",
      "Proposal",
      "Tradeoffs",
      "Rollout Plan",
      "Risks",
      "Open Questions",
    ],
    optional: ["Alternatives Considered", "Links", "Rejection rationale"],
    aliases: {
      "Problem / Current State": "Problem Statement",
      "Rollout / Migration Plan": "Rollout Plan",
      "Risks & Mitigations": "Risks",
    },
    flagUnknown: true,
    maxLines: 250,
    summaryMaxSentences: 6,
    noQuestionsIn: [],
  },
  evidence: {
    // Evidence has exactly two universal sections. The rest of its shape splits by
    // evidence kind — a measurement carries How to Reproduce / Result / Interpretation,
    // a craft reference carries Techniques / When it applies & caveats — and requiring
    // either set would flag half the population for following the other convention.
    required: ["What This Evidence Is", "Links"],
    optional: [
      "How to Reproduce",
      "Result",
      "Interpretation",
      "Techniques",
      "When it applies & caveats",
      "Source & Provenance",
    ],
    aliases: {
      "What this is": "What This Evidence Is",
      "What This Reference Captures": "What This Evidence Is",
      What: "What This Evidence Is",
      "Cross-references": "Links",
      "Interpretation & Caveats": "Interpretation",
    },
    flagUnknown: false,
    maxLines: 250,
    summaryMaxSentences: 6,
    noQuestionsIn: [],
  },
});

export const DocsMcpConfigSchema = z.object({
  roots: RootsSchema.default(() => RootsSchema.parse({})),
  documents: DocumentsSchema.default(() => DocumentsSchema.parse({})),
  search: SearchConfigSchema.default(() => SearchConfigSchema.parse({})),
  templates: TemplatesSchema,
});

export type DocsMcpConfig = z.infer<typeof DocsMcpConfigSchema>;
export type SearchConfig = z.infer<typeof SearchConfigSchema>;

/**
 * Per-initiative manifest: source/initiatives/<slug>/initiative.json.
 * Holds everything that varies by initiative — the tag vocabulary, the ADR id
 * prefix, recommended frontmatter fields, and the agent output root.
 * `slug` is injected by the loader from the directory name (not stored in the file).
 */
export const InitiativeConfigSchema = z
  .object({
    slug: z.string(),
    name: z.string().optional(),
    adr_prefix: z.string().optional(),
    tags: z.array(z.string()).default([]),
    recommends: z.array(z.string()).default([]),
    // Output root for this initiative's agent artifacts
    // (optional; defaults to output/ai/<slug>-agent/).
    agent: z.object({ root: z.string() }).passthrough().optional(),
    // Path of this initiative's hook module (validate / parse per doc_type), relative to
    // the initiative directory. Loaded by the host, never by this schema (RFC-KI-0038).
    hooks: z.string().min(1).optional(),
  })
  .passthrough();

export type InitiativeConfig = z.infer<typeof InitiativeConfigSchema>;

/**
 * Top-level keys the manifest schema recognizes. `slug` is injected by the loader
 * (not authored in the file). The schema itself is `.passthrough()` so unknown keys
 * parse silently — validateInitiativeCore diffs authored keys against this set to
 * surface likely typos (e.g. "tag" for "tags") as warnings. Keep in sync with the
 * schema above.
 */
export const INITIATIVE_CONFIG_KNOWN_KEYS = [
  "slug",
  "name",
  "adr_prefix",
  "tags",
  "recommends",
  "agent",
  "hooks",
] as const;
