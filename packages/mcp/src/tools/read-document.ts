import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { getDocumentById } from "@docs-mcp/core/features/documents/store.js";

export function readDocumentTool(engine: Engine): ToolDef {
  return defineTool({
    name: "read_document",
    description:
      "Read a document by its ID. Returns full frontmatter metadata, when the file last changed in git, and the markdown body. This is the correct tool for ID-based lookup — use this instead of search when you know the document ID.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    schema: {
      id: z.string().describe("Document ID (e.g. ADR-PROJ-0043, RFC-PROJ-0001, wiki/my-initiative/overview)"),
    },
    handler: async args => {
      const doc = await getDocumentById(engine, args.id);
      if (!doc) {
        return { content: [{ type: "text", text: `Document not found: ${args.id}` }], isError: true };
      }

      const lastChanged = engine.lastChanged(doc.relativePath);
      const meta = [
        `# ${doc.id}: ${doc.title}`,
        "",
        `- **Type:** ${doc.doc_type}`,
        `- **Status:** ${doc.status}`,
        doc.succeeded_by.length ? `- **Succeeded by:** ${doc.succeeded_by.join(", ")}` : null,
        `- **Initiative:** ${doc.initiative}`,
        `- **Date:** ${doc.date}`,
        lastChanged ? `- **Last changed:** ${lastChanged}` : null,
        doc.tags.length ? `- **Tags:** ${doc.tags.join(", ")}` : null,
        doc.summary ? `- **Summary:** ${doc.summary}` : null,
        `- **Path:** ${doc.relativePath}`,
        "",
        "---",
        "",
        doc.body,
      ]
        .filter(Boolean)
        .join("\n");

      return { content: [{ type: "text", text: meta }] };
    },
  });
}
