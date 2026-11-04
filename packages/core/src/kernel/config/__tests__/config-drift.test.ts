import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DOC_TYPES } from "../../doc/constants.js";
import { DocumentsSchema, SearchConfigSchema, TemplatesSchema } from "../schema.js";
import { presetDir } from "../preset.js";

// Guards config ↔ code drift for the GLOBAL vocabularies (doc types, statuses)
// AND the search field set + governance knobs (statusPenalties, minScore).
// There is no link-type vocabulary any more: `links` is a flat, untyped list of
// IDs, so neither the config nor the Zod schema declares one.
// Tag vocabularies are per-initiative now (source/initiatives/<slug>/
// initiative.json) and are covered by tag-vocab.test.ts, not here.

interface SearchBlock {
  fields: Array<{ field: string; tokenize: string; resolution: number }>;
  statusPenalties?: Record<string, number>;
  minScore?: number;
  wholeQueryWeight?: number;
}

// The preset holds the shipped configuration; the eval workspace is a copy of it.
const readConfig = (path: string) => JSON.parse(readFileSync(path, "utf-8"));
const presetConfigPath = resolve(presetDir(), "docs-mcp.config.json");
const evalConfigPath = resolve(import.meta.dirname, "../../../../../..", "evals/workspace/docs-mcp.config.json");

const rawConfig = readConfig(presetConfigPath) as {
  documents: { types: string[]; validStatuses: string[]; links?: string[] };
  search: SearchBlock;
  templates?: Record<string, unknown>;
};

const runtime = rawConfig.documents;
const runtimeSearch = rawConfig.search;

const defaults = DocumentsSchema.parse({});
const searchDefaults = SearchConfigSchema.parse({}) as unknown as SearchBlock;

const sorted = (a: readonly string[]) => [...a].sort();
const byField = (fs: SearchBlock["fields"]) => [...fs].sort((a, b) => a.field.localeCompare(b.field));

describe("config ↔ code drift guard", () => {
  it("the eval workspace carries the preset's configuration", () => {
    expect(readConfig(evalConfigPath)).toEqual(readConfig(presetConfigPath));
  });
  it("runtime config types == DOC_TYPES", () => {
    expect(sorted(runtime.types)).toEqual(sorted(DOC_TYPES));
  });
  it("Zod defaults (fresh workspace) match the code enums", () => {
    expect(sorted(defaults.types)).toEqual(sorted(DOC_TYPES));
  });
  // The retired link-type vocabulary must not creep back in: neither the
  // checked-in config nor the Zod default may declare `documents.links`.
  it("no link-type vocabulary is declared anywhere", () => {
    expect(runtime.links).toBeUndefined();
    expect((defaults as Record<string, unknown>).links).toBeUndefined();
  });
  it("Zod default validStatuses stay in sync with the runtime config", () => {
    expect(sorted(defaults.validStatuses)).toEqual(sorted(runtime.validStatuses));
  });

  // Search-field drift: the checked-in search.fields previously could diverge from
  // the schema default silently (EVID-KI-0009 item 9). Guard it explicitly.
  it("runtime search.fields == Zod default search.fields", () => {
    expect(byField(runtimeSearch.fields)).toEqual(byField(searchDefaults.fields));
  });

  // Governance legibility: penalties + floor must be pinned in the checked-in
  // config, not left to fall through to invisible schema defaults.
  it("statusPenalties + minScore are pinned in the config and match the defaults", () => {
    expect(runtimeSearch.statusPenalties).toBeDefined();
    expect(runtimeSearch.minScore).toBe(searchDefaults.minScore);
    expect(runtimeSearch.statusPenalties).toEqual(searchDefaults.statusPenalties);
  });

  // Same rule for the relevance blend: it moves ranking as much as the penalties do, so
  // it must be readable in the checked-in config rather than an invisible schema default.
  it("wholeQueryWeight is pinned in the config and matches the default", () => {
    expect(runtimeSearch.wholeQueryWeight).toBeDefined();
    expect(runtimeSearch.wholeQueryWeight).toBe(searchDefaults.wholeQueryWeight);
  });

  // Body-template contracts. Same governance-legibility rule as the search knobs:
  // the section sets and size ceilings that `validate` warns on must be readable in
  // the checked-in config, not left to fall through to an invisible schema default.
  it("templates are pinned in the config and match the Zod defaults", () => {
    expect(rawConfig.templates).toBeDefined();
    expect(rawConfig.templates).toEqual(TemplatesSchema.parse(undefined));
  });

  it("every contracted doc type is a declared doc type", () => {
    for (const t of Object.keys(TemplatesSchema.parse(undefined))) {
      expect(runtime.types).toContain(t);
    }
  });
});
