/**
 * Write packages/core/schema/reasonry.config.schema.json from the Zod schema. Run after
 * changing the configuration schema: `tsx -C @push-based/reasonry-source scripts/gen-schema.ts`.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { configJsonSchema } from "@push-based/reasonry-core/kernel/config/json-schema.js";

const out = join(import.meta.dirname, "..", "packages", "core", "schema", "reasonry.config.schema.json");
writeFileSync(out, `${JSON.stringify(configJsonSchema(), null, 2)}\n`);
console.log(`wrote ${out}`);
