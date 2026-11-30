/**
 * The JSON Schema of reasonry.config.json, generated from the Zod schema so the two can
 * never disagree. scripts/gen-schema.ts writes it to
 * packages/core/schema/reasonry.config.schema.json, and a test fails when that file is
 * stale. Editors pick it up through the `$schema` field of a workspace's configuration.
 */
import { z } from "zod";
import { ReasonryConfigSchema } from "./schema.js";

/** Where a published workspace configuration points its `$schema`: the engine's major version. */
export const CONFIG_SCHEMA_URL = "https://unpkg.com/@push-based/reasonry-core@2/schema/reasonry.config.schema.json";

export function configJsonSchema(): Record<string, unknown> {
  return {
    $id: CONFIG_SCHEMA_URL,
    title: "Reasonry workspace configuration",
    ...z.toJSONSchema(ReasonryConfigSchema, { io: "input" }),
  };
}
