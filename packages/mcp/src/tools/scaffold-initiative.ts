import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { scaffoldInitiative } from "@push-based/wikiphant-core/features/documents/scaffold-initiative.js";

export function scaffoldInitiativeTool(engine: Engine): ToolDef {
  return defineTool({
    name: "scaffold_initiative",
    description:
      "Create a new initiative from the workspace's templates/initiative/: its initiative.json, an empty AGENTS.md for its own rules, and its charter. Refuses an existing folder or a prefix another initiative holds. Dry-run by default. Before you change the corpus, load the `corpus-maintenance` skill with `get_skill`.",
    annotations: { idempotentHint: true },
    schema: {
      slug: z.string().describe("Folder name of the initiative, such as tram-network"),
      name: z.string().describe("Human-readable name, such as Veltmark Tramways"),
      prefix: z.string().describe('The initiative\'s part of every numbered ID, such as "VT" for DEC-VT-0001'),
      domain: z.string().describe("One phrase on which work needs this knowledge base"),
      tags: z.array(z.string()).optional().describe("The initiative's tag vocabulary"),
      execute: z.boolean().optional().default(false).describe("Create the files (default: dry run / preview)"),
    },
    handler: async args => {
      try {
        const result = await scaffoldInitiative(engine, args);
        const status = result.executed ? "✅ Created" : "🔍 Preview (dry run)";
        const body = result.files.map(f => `### ${f.path}\n\n\`\`\`\n${f.content}\`\`\``).join("\n\n");
        return { content: [{ type: "text", text: `${status} initiative **${result.slug}**\n\n${body}` }] };
      } catch (err) {
        return { content: [{ type: "text", text: (err as Error).message }], isError: true };
      }
    },
  });
}
