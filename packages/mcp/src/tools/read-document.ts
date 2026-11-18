import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { getDocumentById } from "@push-based/wikiphant-core/features/documents/store.js";
import { parseFrontmatter } from "@push-based/wikiphant-core/kernel/md/frontmatter.js";

/** Frontmatter fields that already have a rendered line or sit in the heading. */
const RENDERED = new Set([
  "id",
  "title",
  "doc_type",
  "status",
  "succeeded_by",
  "initiative",
  "date",
  "tags",
  "summary",
]);

function show(value: unknown): string {
  if (Array.isArray(value)) return value.map(show).join(", ");
  if (typeof value === "string") return value;
  return value == null ? "" : JSON.stringify(value);
}

/** Every other frontmatter field under its own key, in file order; empty values are left out. */
function otherFields(raw: string): string[] {
  return Object.entries(parseFrontmatter(raw) ?? {})
    .filter(([key]) => !RENDERED.has(key))
    .map(([key, value]) => [key, show(value)])
    .filter(([, shown]) => shown)
    .map(([key, shown]) => `- **${key}:** ${shown}`);
}

export function readDocumentTool(engine: Engine): ToolDef {
  return defineTool({
    name: "read_document",
    description:
      "Read a document by its ID. Returns full frontmatter metadata, when the file last changed in git, and the markdown body. This is the correct tool for ID-based lookup — use this instead of search when you know the document ID.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    schema: {
      id: z.string().describe("Document ID (e.g. DEC-PROJ-0043, Q-PROJ-0001, wiki/my-initiative/overview)"),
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
        ...otherFields(doc.raw),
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
