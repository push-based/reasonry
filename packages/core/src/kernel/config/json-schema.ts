/**
 * The JSON Schema of wikiphant.config.json, generated from the Zod schema so the two can
 * never disagree. scripts/gen-schema.ts writes it to
 * packages/core/schema/wikiphant.config.schema.json, and a test fails when that file is
 * stale. Editors pick it up through the `$schema` field of a workspace's configuration.
 */
import { z } from "zod";
import { WikiphantConfigSchema } from "./schema.js";

/** Where a published workspace configuration points its `$schema`: the engine's major version. */
export const CONFIG_SCHEMA_URL = "https://unpkg.com/@push-based/wikiphant-core@1/schema/wikiphant.config.schema.json";

export function configJsonSchema(): Record<string, unknown> {
  return {
    $id: CONFIG_SCHEMA_URL,
    title: "Wikiphant workspace configuration",
    ...z.toJSONSchema(WikiphantConfigSchema, { io: "input" }),
  };
}
