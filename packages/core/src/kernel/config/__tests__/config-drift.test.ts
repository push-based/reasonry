import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { WikiphantConfigSchema } from "../schema.js";
import { presetDir } from "../preset.js";

// The preset is the only place configuration values live. These checks keep
// the preset valid against the schema, keep the code's fixed vocabularies in step with
// it, and keep the eval workspace a copy of it. Tag vocabularies are per-initiative and
// covered by tag-vocab.test.ts.

const readConfig = (path: string) => JSON.parse(readFileSync(path, "utf-8"));
const presetConfigPath = resolve(presetDir(), "wikiphant.config.json");
const evalConfigPath = resolve(import.meta.dirname, "../../../../../..", "evals/workspace/wikiphant.config.json");

const preset = WikiphantConfigSchema.parse(readConfig(presetConfigPath));

describe("config ↔ code drift guard", () => {
  it("the preset's configuration satisfies the schema", () => {
    expect(() => WikiphantConfigSchema.parse(readConfig(presetConfigPath))).not.toThrow();
  });

  it("the eval workspace carries the preset's configuration", () => {
    expect(readConfig(evalConfigPath)).toEqual(readConfig(presetConfigPath));
  });

  it("the preset declares every role and the per-initiative types the scans cover", () => {
    expect(Object.keys(preset.types)).toEqual([
      "decision",
      "question",
      "evidence",
      "charter",
      "context",
      "plan",
      "report",
    ]);
  });

  it("no link-type vocabulary is declared: links is a flat, untyped list of IDs", () => {
    for (const block of Object.values(readConfig(presetConfigPath).types as Record<string, object>)) {
      expect(block).not.toHaveProperty("links");
    }
  });

  it("the role types carry the template contracts the validator checks", () => {
    for (const t of ["decision", "question", "evidence"])
      expect(preset.types[t].template?.required.length).toBeGreaterThan(0);
  });
});
