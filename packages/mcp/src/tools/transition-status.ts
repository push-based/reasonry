import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { transitionStatus } from "@push-based/wikiphant-core/features/documents/transition.js";
import { RESOLUTION_ACTIONS } from "@push-based/wikiphant-core/kernel/doc/constants.js";

export function transitionStatusTool(engine: Engine): ToolDef {
  return defineTool({
    name: "transition_status",
    description:
      "Transition a document's status: update the frontmatter and, when superseding, add the banner. The file stays in its folder. Dry-run by default. Before you change the corpus, load the `corpus-maintenance` skill with `get_skill`.",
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
        .describe("Why the document is retired when no document replaces it. Written into a banner in the body."),
      resolution: z
        .object({
          action: z.enum(RESOLUTION_ACTIONS as [string, ...string[]]).describe("What closing the report took"),
          note: z.string().describe("What was done, or why nothing was. Replaces the placeholder under ## Resolution."),
          resulting_docs: z.array(z.string()).optional().describe("IDs of documents created or changed to resolve it"),
          resolved_by: z.string().optional().describe("Who resolved it, as a role (default: maintainer)"),
        })
        .optional()
        .describe("Required when a report moves to resolved: written as the frontmatter `resolution` block."),
      execute: z.boolean().optional().default(false).describe("Apply changes (default: dry run / preview)"),
    },
    handler: async args => {
      try {
        const result = await transitionStatus(engine, {
          id: args.id,
          toStatus: args.to_status,
          succeededBy: typeof args.succeeded_by === "string" ? [args.succeeded_by] : args.succeeded_by,
          reason: args.reason,
          resolution: args.resolution && {
            action: args.resolution.action,
            note: args.resolution.note,
            resultingDocs: args.resolution.resulting_docs,
            resolvedBy: args.resolution.resolved_by,
          },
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
