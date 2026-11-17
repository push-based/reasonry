import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { refsCore, orphansCore } from "@push-based/wikiphant-core/features/refs/refs.js";

export function findReferencesTool(engine: Engine): ToolDef {
  return defineTool({
    name: "find_references",
    description: "Find all references to a document ID, or list orphan documents with no incoming references.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    schema: {
      id: z.string().optional().describe("Document ID to find references for"),
      orphans: z.boolean().optional().default(false).describe("List orphan documents instead"),
    },
    handler: async args => {
      if (args.orphans) {
        const result = await orphansCore(engine, {});
        if (!result.orphans.length) {
          return { content: [{ type: "text", text: "No orphan documents found." }] };
        }
        const lines = result.orphans.map(o => `- **${o.id}** (${o.status}) — ${o.relPath}`);
        return {
          content: [{ type: "text", text: `Found ${result.orphans.length} orphan documents:\n\n${lines.join("\n")}` }],
        };
      }

      if (!args.id) {
        return { content: [{ type: "text", text: "Either 'id' or 'orphans: true' is required." }], isError: true };
      }

      const result = await refsCore(engine, [args.id], {});
      const entry = result.references[args.id];
      if (!entry || !entry.sources.length) {
        return { content: [{ type: "text", text: `No references found for ${args.id}.` }] };
      }

      const lines = entry.sources.map(
        s =>
          `- **${s.sourceId ?? "(unknown)"}** references ${args.id} via ${s.refs.map(r => r.refType).join(", ")} in ${s.sourcePath}`,
      );
      return {
        content: [
          { type: "text", text: `Found ${entry.totalReferences} references to ${args.id}:\n\n${lines.join("\n")}` },
        ],
      };
    },
  });
}
