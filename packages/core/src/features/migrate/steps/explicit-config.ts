/**
 * Step `explicit-config`: write every configuration value into wikiphant.config.json, set
 * `version: 1`, and point `$schema` at the configuration's JSON Schema.
 *
 * Before version 1 the engine filled a missing file, block, or field from defaults in its
 * schema and dropped unknown fields without a word. Version 1 has no defaults and rejects
 * unknown fields, so this step writes out exactly what the older engine ran on: the
 * defaults below are a frozen copy of that schema's, and they never change.
 */
import type { MigrationStep } from "../run.js";
import { CONFIG_SCHEMA_URL } from "../../../kernel/config/json-schema.js";

const CONFIG = "wikiphant.config.json";

type Json = Record<string, unknown>;

/** The defaults of the last configuration without a version. */
const LEGACY_DEFAULTS: Json = {
  roots: {
    source: "source/initiatives",
    wiki: "wiki",
  },
  documents: {
    types: ["adr", "rfc", "evidence", "charter", "context", "plan", "report"],
    validStatuses: [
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
    ],
  },
  search: {
    fields: [
      {
        field: "title",
        tokenize: "forward",
        resolution: 9,
      },
      {
        field: "id",
        tokenize: "strict",
        resolution: 5,
      },
      {
        field: "summary",
        tokenize: "forward",
        resolution: 7,
      },
      {
        field: "body",
        tokenize: "forward",
        resolution: 3,
      },
    ],
    tagFields: ["initiative", "doc_type", "status", "provenance"],
    storeFields: ["title", "status", "initiative", "tags", "summary"],
    encoder: "LatinBalance",
    context: {
      depth: 2,
      resolution: 5,
      bidirectional: true,
    },
    cache: 100,
    suggest: true,
    statusPenalties: {
      archived: 0.1,
      superseded: 0.1,
      rejected: 0.1,
    },
    minScore: 0.15,
    wholeQueryWeight: 0.5,
  },
  templates: {
    adr: {
      required: ["Context", "Decision", "Consequences", "Alternatives Considered"],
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
  },
};

const FIELD_DEFAULTS: Json = { tokenize: "forward", resolution: 5 };
const TEMPLATE_DEFAULTS: Json = { required: [], optional: [], aliases: {}, flagUnknown: false, noQuestionsIn: [] };
const TEMPLATE_KEYS = [
  "required",
  "optional",
  "aliases",
  "flagUnknown",
  "maxLines",
  "summaryMaxWords",
  "summaryMaxSentences",
  "noQuestionsIn",
];

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Keep the known keys of `given`, fill the rest from `defaults`; report dropped keys. */
function fill(defaults: Json, given: unknown, at: string, dropped: string[], keys = Object.keys(defaults)): Json {
  const source = isObject(given) ? given : {};
  for (const k of Object.keys(source)) if (!keys.includes(k)) dropped.push(`${at}${k}`);
  const out: Json = {};
  for (const k of keys) {
    if (k in source) out[k] = source[k];
    else if (k in defaults) out[k] = defaults[k];
  }
  return out;
}

/** The old engine's reading of a raw configuration, made explicit. */
export function explicitLegacyConfig(raw: unknown, dropped: string[] = []): Json {
  const d = LEGACY_DEFAULTS as Record<string, Json>;
  const given = isObject(raw) ? raw : {};
  for (const k of Object.keys(given)) if (!["roots", "documents", "search", "templates"].includes(k)) dropped.push(k);

  const search = fill(d.search, given.search, "search.", dropped);
  search.context = fill(d.search.context as Json, search.context, "search.context.", dropped);
  if (Array.isArray(search.fields)) {
    search.fields = search.fields.map((f, i) =>
      fill({ field: "", ...FIELD_DEFAULTS }, f, `search.fields.${i}.`, dropped),
    );
  }

  const templates = isObject(given.templates) ? given.templates : d.templates;
  const filledTemplates: Json = {};
  for (const [type, contract] of Object.entries(templates)) {
    filledTemplates[type] = fill(TEMPLATE_DEFAULTS, contract, `templates.${type}.`, dropped, TEMPLATE_KEYS);
  }

  return {
    $schema: CONFIG_SCHEMA_URL,
    version: 1,
    roots: fill(d.roots, given.roots, "roots.", dropped),
    documents: fill(d.documents, given.documents, "documents.", dropped),
    search,
    templates: filledTemplates,
  };
}

export const explicitConfig: MigrationStep = {
  id: "explicit-config",
  title: "Write every configuration value explicitly and set version 1",
  run(files) {
    const text = files.read(CONFIG);
    let raw: unknown = {};
    if (text !== null) {
      raw = JSON.parse(text);
      if (isObject(raw) && raw.version !== undefined) return;
    }
    const dropped: string[] = [];
    const config = explicitLegacyConfig(raw, dropped);
    const note = dropped.length ? `; dropped unknown fields the engine ignored: ${dropped.join(", ")}` : "";
    files.write(
      CONFIG,
      `${JSON.stringify(config, null, 2)}\n`,
      text === null
        ? `created with the values the engine used by default${note}`
        : `filled every value and set version 1${note}`,
    );
  },
};
