/**
 * The JSON Schema of docs-mcp.config.json, generated from the Zod schema so the two can
 * never disagree (decision 86). scripts/gen-schema.ts writes it to
 * packages/core/schema/docs-mcp.config.schema.json, and a test fails when that file is
 * stale. Editors pick it up through the `$schema` field of a workspace's configuration.
 */
import { z } from "zod";
import { DocsMcpConfigSchema } from "./schema.js";

/** Where a published workspace configuration points its `$schema`: the engine's major version. */
export const CONFIG_SCHEMA_URL = "https://unpkg.com/@docs-mcp/core@3/schema/docs-mcp.config.schema.json";

export function configJsonSchema(): Record<string, unknown> {
  return {
    $id: CONFIG_SCHEMA_URL,
    title: "docs-mcp workspace configuration",
    ...z.toJSONSchema(DocsMcpConfigSchema, { io: "input" }),
  };
}
