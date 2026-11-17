import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { scaffoldDocument } from "@push-based/wikiphant-core/features/documents/scaffold.js";

export function scaffoldDocumentTool(engine: Engine): ToolDef {
  return defineTool({
    name: "scaffold_document",
    description:
      "Create a new document of a configured type, such as a decision, an open question, or evidence, with its ID and its template body. Dry-run by default. Before you change the corpus, load the `corpus-maintenance` skill with `get_skill`.",
    annotations: { idempotentHint: true },
    schema: {
      type: z.string().describe("Document type to create: any type `get_config` lists except report"),
      name: z
        .string()
        .optional()
        .describe(
          "For a type with named IDs, such as plan: the name part, so `roadmap` gives PLAN-ROADMAP in roadmap.md",
        ),
      initiative: z.string().describe("Initiative slug (e.g. my-initiative, other-initiative)"),
      title: z.string().describe("Document title"),
      targetDir: z
        .string()
        .optional()
        .describe(
          "Where to place the file (defaults to the conventional location for the type). Placement only — the ID is always minted from the highest existing number across the whole initiative.",
        ),
      tags: z
        .array(z.string())
        .optional()
        .describe(
          "Frontmatter tags, validated against the initiative's own tag vocabulary (its initiative.json). Preferred over domain/layers.",
        ),
      domain: z.string().optional().describe("Legacy tag domain (e.g. topic/performance) — prefer 'tags'"),
      layers: z.array(z.string()).optional().describe("Legacy tag layers (e.g. topic/security) — prefer 'tags'"),
      owners: z.array(z.string()).optional().describe("Document owners (team/org names, not individuals)"),
      reviewers: z.array(z.string()).optional().describe("Document reviewers (team/org names, not individuals)"),
      summary: z.string().optional().describe("Frontmatter summary (1-3 sentences)"),
      execute: z.boolean().optional().default(false).describe("Actually create the file (default: dry run / preview)"),
    },
    handler: async args => {
      try {
        const result = await scaffoldDocument(engine, {
          type: args.type,
          name: args.name,
          initiative: args.initiative,
          title: args.title,
          targetDir: args.targetDir,
          tags: args.tags,
          domain: args.domain,
          layers: args.layers,
          owners: args.owners,
          reviewers: args.reviewers,
          summary: args.summary,
          execute: args.execute,
        });

        const status = result.executed ? "✅ Created" : "🔍 Preview (dry run)";
        // A preview reserves nothing, so its ID is only valid until someone writes.
        // Say so, or a caller previewing several documents reads N identical IDs as N
        // reservations and then writes them one on top of the other.
        const idNote = result.idProvisional
          ? " _(provisional — not reserved; re-run with execute:true one document at a time)_"
          : "";
        return {
          content: [
            {
              type: "text",
              text: `${status}\n\n**ID:** ${result.id}${idNote}\n**File:** ${result.filePath}\n\n\`\`\`markdown\n${result.content}\`\`\``,
            },
          ],
        };
      } catch (err) {
        return { content: [{ type: "text", text: `Scaffold error: ${(err as Error).message}` }], isError: true };
      }
    },
  });
}
