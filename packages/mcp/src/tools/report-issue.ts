import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { reportIssue } from "@push-based/wikiphant-core/features/documents/report.js";

export function reportIssueTool(engine: Engine): ToolDef {
  return defineTool({
    name: "report_issue",
    description:
      "Create a structured report when an agent detects a problem with canonical knowledge. " +
      "Use for drift (canonical knowledge doesn't match code), contradiction (two sources conflict), " +
      "or missing-evidence (a decision lacks backing evidence). " +
      "Creates a report file in source/reports/. Dry-run by default.",
    annotations: { idempotentHint: false },
    // The Reader server offers this tool to agents outside the workspace, so every text field has a cap.
    schema: {
      type: z
        .enum(["drift", "contradiction", "missing-evidence"])
        .describe(
          "What kind of issue. 'drift': canonical knowledge doesn't match code or runtime. 'contradiction': two canonical sources conflict. 'missing-evidence': a decision lacks backing evidence.",
        ),
      related_sources: z
        .array(z.string())
        .min(1)
        .max(50)
        .describe(
          "IDs of canonical documents involved (e.g. ['DEC-PROJ-0043', 'EVID-PROJ-0010']). Each must resolve to an existing document.",
        ),
      description: z
        .string()
        .max(20_000)
        .describe("What the agent observed. Be specific: what was expected vs. what was found."),
      context: z
        .string()
        .max(20_000)
        .optional()
        .describe("Optional supporting detail: code snippet, file path, runtime observation, or error message."),
      reporter: z
        .string()
        .max(200)
        .optional()
        .describe("Agent identity (e.g. 'agent/consumer-repo'). Falls back to 'unknown'."),
      execute: z.boolean().optional().default(false).describe("Actually create the file (default: dry run / preview)."),
    },
    handler: async args => {
      try {
        const result = await reportIssue(engine, {
          type: args.type,
          related_sources: args.related_sources,
          description: args.description,
          context: args.context,
          reporter: args.reporter,
          execute: args.execute,
        });

        const status = result.executed ? "✅ Created" : "🔍 Preview (dry run)";
        return {
          content: [
            {
              type: "text",
              text: `${status}\n\n**Report ID:** ${result.report_id}\n**File:** ${result.path}\n\n\`\`\`markdown\n${result.content}\`\`\``,
            },
          ],
        };
      } catch (err) {
        const message = (err as Error).message;
        return { content: [{ type: "text", text: `Report error: ${message}` }], isError: true };
      }
    },
  });
}
