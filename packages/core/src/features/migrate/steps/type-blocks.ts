/**
 * Step `type-blocks`: replace `documents.types`, `documents.validStatuses`, `templates`,
 * and `search.statusPenalties` with one block per document type (decision 82).
 *
 * The old configuration held one status list for every type, and the engine checked
 * reports against a list of its own. Each block gets the list its type was checked
 * against, so the step changes no verdict. A status the old search penalised becomes a
 * status that is not live, and the penalty becomes `search.retiredPenalty`. The labels,
 * ID rules, and folders below are what the engine had built in for each type.
 */
import type { MigrationStep } from "../run.js";

const CONFIG = "docs-mcp.config.json";
type Json = Record<string, unknown>;

const BUILT_IN: Record<string, { label: string; id: { start: string; form: string }; folder?: string }> = {
  adr: { label: "ADR", id: { start: "ADR", form: "numbered" }, folder: "decisions" },
  rfc: { label: "RFC", id: { start: "RFC", form: "numbered" }, folder: "proposals" },
  evidence: { label: "Evidence", id: { start: "EVID", form: "numbered" }, folder: "evidence" },
  charter: { label: "Charter", id: { start: "CHARTER", form: "fixed" }, folder: "context" },
  context: { label: "Context", id: { start: "CONTEXT", form: "named" }, folder: "context" },
  plan: { label: "Plan", id: { start: "PLAN", form: "named" }, folder: "plan" },
  report: { label: "Report", id: { start: "RPT", form: "numbered" } },
};
const ROLES = ["adr", "rfc", "evidence", "report"];
const REPORT_STATUSES = ["open", "resolved", "rejected"];

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

export function typeBlocksFrom(config: Json, notes: string[] = []): Json {
  const documents = (config.documents ?? {}) as { types?: string[]; validStatuses?: string[] };
  const search = { ...(config.search as Json) };
  const templates = (config.templates ?? {}) as Json;
  const penalties = (search.statusPenalties ?? {}) as Record<string, number>;
  delete search.statusPenalties;

  const retired = Object.entries(penalties).filter(([, p]) => p < 1);
  const values = [...new Set(retired.map(([, p]) => p))];
  if (values.length > 1) notes.push(`penalties differed (${values.join(", ")}); kept the strongest`);
  const ordered: Json = {};
  for (const [k, v] of Object.entries(search)) {
    ordered[k] = v;
    if (k === "suggest") ordered.retiredPenalty = values.length ? Math.min(...values) : 1;
  }
  if (!("retiredPenalty" in ordered)) ordered.retiredPenalty = values.length ? Math.min(...values) : 1;
  const retiredNames = new Set(retired.map(([s]) => s));

  const names = [...(documents.types ?? [])];
  for (const role of ROLES) {
    if (!names.includes(role)) {
      names.push(role);
      notes.push(`added the ${role} type, which the engine requires`);
    }
  }
  const types: Json = {};
  for (const name of names) {
    const known = BUILT_IN[name];
    if (!known) notes.push(`gave the custom type ${name} the folder "${name}"; check its label and ID rule`);
    const statuses = name === "report" ? REPORT_STATUSES : (documents.validStatuses ?? []);
    const block: Json = {
      label: known?.label ?? name,
      id: known?.id ?? { start: name.toUpperCase().replace(/[^A-Z0-9]/g, ""), form: "numbered" },
    };
    const folder = known ? known.folder : name;
    if (folder) block.folder = folder;
    block.statuses = statuses.map(s => ({ name: s, live: !retiredNames.has(s) }));
    if (isObject(templates[name])) block.template = templates[name];
    types[name] = block;
  }

  const out: Json = {};
  for (const [k, v] of Object.entries(config)) {
    if (k === "documents") out.types = types;
    else if (k === "templates") continue;
    else if (k === "search") out.search = ordered;
    else out[k] = v;
  }
  return out;
}

export const typeBlocks: MigrationStep = {
  id: "type-blocks",
  title: "Describe each document type in one configuration block",
  run(files) {
    const text = files.read(CONFIG);
    if (text === null) return;
    const config = JSON.parse(text) as Json;
    if (!("documents" in config)) return;
    const notes: string[] = [];
    const next = typeBlocksFrom(config, notes);
    const summary = `moved types, statuses, templates, and search penalties into type blocks${notes.length ? `; ${notes.join("; ")}` : ""}`;
    files.write(CONFIG, `${JSON.stringify(next, null, 2)}\n`, summary);
  },
};
