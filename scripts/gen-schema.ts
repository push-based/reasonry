/**
 * Write packages/core/schema/wikiphant.config.schema.json from the Zod schema. Run after
 * changing the configuration schema: `tsx -C @push-based/wikiphant-source scripts/gen-schema.ts`.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { configJsonSchema } from "@push-based/wikiphant-core/kernel/config/json-schema.js";

const out = join(import.meta.dirname, "..", "packages", "core", "schema", "wikiphant.config.schema.json");
writeFileSync(out, `${JSON.stringify(configJsonSchema(), null, 2)}\n`);
console.log(`wrote ${out}`);
