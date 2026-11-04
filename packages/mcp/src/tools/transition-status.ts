import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { transitionStatus } from "@docs-mcp/core/features/documents/transition.js";

export function transitionStatusTool(engine: Engine): ToolDef {
  return defineTool({
    name: "transition_status",
    description:
      "Transition a document's status: update the frontmatter and append the changelog. The file stays in its folder. Dry-run by default.",
    annotations: { destructiveHint: true },
    schema: {
      id: z.string().describe("Document ID to transition"),
      to_status: z.string().describe("Target status"),
      // Accepts a bare string for the common single-successor call and coerces it to a
      // one-element array below, so naming one successor stays ergonomic.
      succeeded_by: z
        .union([z.string(), z.array(z.string())])
        .optional()
        .describe(
          "Successor document ID(s) — recorded in the top-level `succeeded_by` array. Accepts a single ID or a list. Superseding needs this or `reason`.",
        ),
      reason: z
        .string()
        .optional()
        .describe("Why the document is superseded when no document replaces it. Written into a banner in the body."),
      no_changelog: z.boolean().optional().default(false).describe("Skip changelog entry"),
      execute: z.boolean().optional().default(false).describe("Apply changes (default: dry run / preview)"),
    },
    handler: async args => {
      try {
        const result = await transitionStatus(engine, {
          id: args.id,
          toStatus: args.to_status,
          succeededBy: typeof args.succeeded_by === "string" ? [args.succeeded_by] : args.succeeded_by,
          reason: args.reason,
          noChangelog: args.no_changelog,
          execute: args.execute,
        });

        const status = result.executed ? "✅ Executed" : "🔍 Preview (dry run)";
        const actionsList = result.actions.map((a, i) => `${i + 1}. ${a.description}`).join("\n");
        return {
          content: [
            {
              type: "text",
              text: `${status}\n\n**${result.id}:** ${result.fromStatus} → ${result.toStatus}\n**File:** ${result.filePath}${result.filePath !== result.newFilePath ? ` → ${result.newFilePath}` : ""}\n\n**Actions:**\n${actionsList}`,
            },
          ],
        };
      } catch (err) {
        return { content: [{ type: "text", text: `Transition error: ${(err as Error).message}` }], isError: true };
      }
    },
  });
}
