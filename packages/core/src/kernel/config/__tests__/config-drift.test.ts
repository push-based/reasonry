import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DOC_TYPES } from "../../doc/constants.js";
import { DocsMcpConfigSchema } from "../schema.js";
import { presetDir } from "../preset.js";

// The preset is the only place configuration values live (decision 7). These checks keep
// the preset valid against the schema, keep the code's fixed vocabularies in step with
// it, and keep the eval workspace a copy of it. Tag vocabularies are per-initiative and
// covered by tag-vocab.test.ts.

const readConfig = (path: string) => JSON.parse(readFileSync(path, "utf-8"));
const presetConfigPath = resolve(presetDir(), "docs-mcp.config.json");
const evalConfigPath = resolve(import.meta.dirname, "../../../../../..", "evals/workspace/docs-mcp.config.json");

const preset = DocsMcpConfigSchema.parse(readConfig(presetConfigPath));
const sorted = (a: readonly string[]) => [...a].sort();

describe("config ↔ code drift guard", () => {
  it("the preset's configuration satisfies the schema", () => {
    expect(() => DocsMcpConfigSchema.parse(readConfig(presetConfigPath))).not.toThrow();
  });

  it("the eval workspace carries the preset's configuration", () => {
    expect(readConfig(evalConfigPath)).toEqual(readConfig(presetConfigPath));
  });

  it("the preset declares exactly the doc types the code knows", () => {
    expect(sorted(preset.documents.types)).toEqual(sorted(DOC_TYPES));
  });

  it("no link-type vocabulary is declared: links is a flat, untyped list of IDs", () => {
    expect((readConfig(presetConfigPath).documents as Record<string, unknown>).links).toBeUndefined();
  });

  it("every contracted doc type is a declared doc type", () => {
    for (const t of Object.keys(preset.templates)) expect(preset.documents.types).toContain(t);
  });

  it("every status with a search penalty is a declared status", () => {
    for (const s of Object.keys(preset.search.statusPenalties)) expect(preset.documents.validStatuses).toContain(s);
  });
});
