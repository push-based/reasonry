import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { recoverInitiativeManifest } from "@push-based/wikiphant-core/features/documents/recover.js";

export function recoverInitiativeTool(engine: Engine): ToolDef {
  return defineTool({
    name: "recover_initiative",
    description:
      "Reconstruct an initiative.json manifest for an initiative that has none, or whose manifest is corrupt. Takes the ID prefix from the prefix argument, the corrupt manifest, or the charter's legacy adr_prefix, and proposes a tag vocabulary from tags observed across the initiative's documents. Refuses to overwrite a valid manifest. Dry-run by default. Before you change the corpus, load the `corpus-maintenance` skill with `get_skill`.",
    annotations: { idempotentHint: true },
    schema: {
      slug: z.string().describe("Initiative slug whose manifest to recover"),
      prefix: z
        .string()
        .regex(/^[A-Z][A-Z0-9]*$/)
        .optional()
        .describe(
          'The initiative\'s ID prefix, such as "VT" for DEC-VT-0001, when neither the manifest nor the charter holds one',
        ),
      domain: z
        .string()
        .min(1)
        .optional()
        .describe("One phrase on which work needs this knowledge base, when the manifest doesn't hold one"),
      execute: z
        .boolean()
        .optional()
        .default(false)
        .describe("Actually write initiative.json (default: dry run / preview)"),
    },
    handler: async args => {
      try {
        const result = await recoverInitiativeManifest(engine, {
          slug: args.slug,
          prefix: args.prefix,
          domain: args.domain,
          execute: args.execute,
        });

        const status = result.executed ? "✅ Wrote" : "🔍 Preview (dry run)";
        const prior = result.priorState === "invalid" ? "replacing a corrupt manifest" : "no manifest existed";
        const prefixLine = `**prefix (from ${result.prefixSource}):** ${result.prefix}`;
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
