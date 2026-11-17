import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { configJsonSchema, CONFIG_SCHEMA_URL } from "../json-schema.js";
import { presetDir } from "../preset.js";

const shipped = join(import.meta.dirname, "..", "..", "..", "..", "schema", "wikiphant.config.schema.json");

describe("configuration JSON Schema", () => {
  it("the shipped file matches the Zod schema: run `pnpm gen-schema` after changing it", () => {
    expect(JSON.parse(readFileSync(shipped, "utf-8"))).toEqual(configJsonSchema());
  });

  it("the preset points its $schema at the published file", () => {
    const preset = JSON.parse(readFileSync(join(presetDir(), "wikiphant.config.json"), "utf-8"));
    expect(preset.$schema).toBe(CONFIG_SCHEMA_URL);
  });
});
