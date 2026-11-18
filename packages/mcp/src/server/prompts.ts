/**
 * MCP prompts exposed by the Keeper server.
 */

import type { McpServer } from "@modelcontextprotocol/server";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { z } from "zod";
import { getDocumentById } from "@push-based/wikiphant-core/features/documents/store.js";
import { queryGraph } from "@push-based/wikiphant-core/features/graph/query.js";
import { validate } from "@push-based/wikiphant-core/features/validate/run.js";
import { refsCore } from "@push-based/wikiphant-core/features/refs/refs.js";

export function registerPrompts(server: McpServer, engine: Engine): void {
  server.registerPrompt(
    "review-document",
    {
      description: "Load a document with its references and validation status for review.",
      argsSchema: z.object({ id: z.string().describe("Document ID to review") }),
    },
    async args => {
      const doc = await getDocumentById(engine, args.id);
      if (!doc) {
        return { messages: [{ role: "user", content: { type: "text", text: `Document not found: ${args.id}` } }] };
      }

      const refs = await refsCore(engine, [args.id], {});
      const validationResult = await validate(engine, "source", { strict: false });

      const docIssues = validationResult.source?.issues.filter(i => i.file === doc.relativePath) ?? [];

      return {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Please review this document:\n\n# ${doc.id}: ${doc.title}\n\n**Status:** ${doc.status}\n**Type:** ${doc.doc_type}\n**Initiative:** ${doc.initiative}\n**Tags:** ${doc.tags.join(", ") || "(none)"}\n\n---\n\n${doc.body}\n\n---\n\n## References\n${(() => {
                const entry = refs.references[args.id];
                if (!entry?.sources.length) return "(none)";
                return entry.sources
                  .map(s => `- ${s.sourceId ?? "?"} → ${args.id} via ${s.refs.map(r => r.refType).join(", ")}`)
                  .join("\n");
              })()}\n\n## Validation Issues (${docIssues.length})\n${docIssues.map(i => i.errors.concat(i.warnings).join("; ")).join("\n") || "No issues found."}`,
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "impact-analysis",
    {
      description: "Analyze the impact of changing a document — loads graph ancestors and descendants.",
      argsSchema: z.object({ id: z.string().describe("Document ID to analyze") }),
    },
    async args => {
      let ancestors: unknown, descendants: unknown;
      try {
        ancestors = await queryGraph(engine, "ancestors", { id: args.id });
      } catch {
        ancestors = { error: "Could not load ancestors" };
      }
      try {
        descendants = await queryGraph(engine, "descendants", { id: args.id });
      } catch {
        descendants = { error: "Could not load descendants" };
      }

      const doc = await getDocumentById(engine, args.id);
      const docInfo = doc ? `**${doc.id}:** ${doc.title} (${doc.doc_type}, ${doc.status})` : `Document: ${args.id}`;

      return {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Please analyze the impact of changing this document:\n\n${docInfo}\n\n## Ancestors (documents this depends on)\n\`\`\`json\n${JSON.stringify(ancestors, null, 2)}\n\`\`\`\n\n## Descendants (documents that depend on this)\n\`\`\`json\n${JSON.stringify(descendants, null, 2)}\n\`\`\`\n\nPlease identify:\n1. What would be affected if this document changes?\n2. Are there any circular dependencies?\n3. Which documents should be reviewed together?`,
            },
          },
        ],
      };
    },
  );
}
