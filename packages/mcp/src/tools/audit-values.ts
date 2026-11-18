import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { getAllDocuments } from "@push-based/wikiphant-core/features/documents/store.js";

export function auditValuesTool(engine: Engine): ToolDef {
  return defineTool({
    name: "audit_values",
    description:
      "Audit unique values for one or more frontmatter fields across all documents. Useful for discovering tag drift, unknown statuses, or inconsistent field usage.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    schema: {
      fields: z.array(z.string()).describe("Frontmatter fields to audit (e.g. ['status', 'tags', 'doc_type'])"),
      initiative: z.string().optional().describe("Filter by initiative slug"),
      doc_type: z.string().optional().describe("Filter by document type"),
    },
    handler: async args => {
      let docs = await getAllDocuments(engine);

      if (args.initiative) docs = docs.filter(d => d.initiative === args.initiative);
      if (args.doc_type) docs = docs.filter(d => d.doc_type === args.doc_type);

      const audit: Record<string, Record<string, number>> = {};
      for (const field of args.fields) {
        const counts: Record<string, number> = {};
        for (const doc of docs) {
          const value = (doc as unknown as Record<string, unknown>)[field];
          if (value === undefined || value === null || value === "") continue;
          if (Array.isArray(value)) {
            for (const v of value) {
              const s = String(v);
              counts[s] = (counts[s] ?? 0) + 1;
            }
          } else {
            // oxlint-disable-next-line typescript/no-base-to-string -- frontmatter scalars
            const s = String(value);
            counts[s] = (counts[s] ?? 0) + 1;
          }
        }
        audit[field] = counts;
      }

      const parts = args.fields.map(field => {
        const counts = audit[field];
        const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
        if (!entries.length) return `## ${field}\n(no values found)`;
        return `## ${field}\n${entries.map(([val, count]) => `- ${val}: ${count}`).join("\n")}`;
      });

      return {
        content: [
          {
            type: "text",
            text: `# Audit Values (${docs.length} documents)\n\n${parts.join("\n\n")}`,
          },
        ],
      };
    },
  });
}
