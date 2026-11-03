import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { recoverInitiativeManifest } from "@docs-mcp/core/features/documents/recover.js";

export function recoverInitiativeTool(engine: Engine): ToolDef {
  return defineTool({
    name: "recover_initiative",
    description:
      "Reconstruct an initiative.json manifest for an initiative that has none, or whose manifest is corrupt. Derives adr_prefix from the charter and proposes a tag vocabulary from tags observed across the initiative's documents. Refuses to overwrite a valid manifest. Dry-run by default.",
    annotations: { idempotentHint: true },
    schema: {
      slug: z.string().describe("Initiative slug whose manifest to recover"),
      execute: z
        .boolean()
        .optional()
        .default(false)
        .describe("Actually write initiative.json (default: dry run / preview)"),
    },
    handler: async args => {
      try {
        const result = await recoverInitiativeManifest(engine, { slug: args.slug, execute: args.execute });

        const status = result.executed ? "✅ Wrote" : "🔍 Preview (dry run)";
        const prior = result.priorState === "invalid" ? "replacing a corrupt manifest" : "no manifest existed";
        const prefixLine = result.adrPrefix
          ? `**adr_prefix (from charter):** ${result.adrPrefix}`
          : `**adr_prefix:** (none — charter has no adr_prefix; IDs will mint as bare "ADR-…")`;
        return {
          content: [
            {
              type: "text",
              text: `${status} initiative.json for **${result.slug}** (${prior}).\n\n${prefixLine}\n**Inferred tags:** ${result.inferredTags.length} (from ${result.documentsScanned} documents)\n\n⚠️ The inferred vocabulary is a heuristic — review it before applying; observed tags may include historical or erroneous entries.\n\n**File:** ${result.path}\n\n\`\`\`json\n${result.content}\`\`\``,
            },
          ],
        };
      } catch (err) {
        return { content: [{ type: "text", text: `Recover error: ${(err as Error).message}` }], isError: true };
      }
    },
  });
}
