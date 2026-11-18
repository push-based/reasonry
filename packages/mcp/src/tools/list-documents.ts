import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { getAllDocuments } from "@push-based/wikiphant-core/features/documents/store.js";

export function listDocumentsTool(engine: Engine): ToolDef {
  return defineTool({
    name: "list_documents",
    description:
      "List and filter documents by type, status, tags, or initiative. Returns metadata for each matching document.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    schema: {
      doc_type: z.string().optional().describe("Filter by doc type"),
      status: z
        .union([z.string(), z.array(z.string())])
        .optional()
        .describe("Filter by status — one status or an OR-set. `get_config` lists the statuses of each type."),
      exclude_status: z
        .array(z.string())
        .optional()
        .describe(
          "Drop documents whose status is in this set, such as the statuses that aren't live, to keep only current documents. ANDed with `status`.",
        ),
      initiative: z.string().optional().describe("Filter by initiative slug"),
      tags: z.array(z.string()).optional().describe("Filter by tags (match any)"),
      date_since: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD")
        .optional()
        .describe(
          "Keep documents whose frontmatter `date` is on or after this day (YYYY-MM-DD). The date records creation or the last status change, not edits.",
        ),
      waiting: z
        .boolean()
        .optional()
        .describe("true: only documents with a `waits_on` condition; false: only documents without one"),
      changed_since: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD")
        .optional()
        .describe(
          "Keep documents last committed on or after this day (YYYY-MM-DD, UTC), plus documents with uncommitted changes. Commits in .git-blame-ignore-revs don't count.",
        ),
      group_by: z
        .enum(["doc_type", "status", "initiative", "none"])
        .optional()
        .default("none")
        .describe("Group results"),
    },
    handler: async args => {
      let docs = await getAllDocuments(engine);

      if (args.doc_type) docs = docs.filter(d => d.doc_type === args.doc_type);
      const statusList = args.status == null ? [] : Array.isArray(args.status) ? args.status : [args.status];
      if (statusList.length) docs = docs.filter(d => statusList.includes(d.status));
      if (args.exclude_status?.length) docs = docs.filter(d => !args.exclude_status!.includes(d.status));
      if (args.initiative) docs = docs.filter(d => d.initiative === args.initiative);
      if (args.tags?.length) docs = docs.filter(d => d.tags.some(t => args.tags!.includes(t)));
      if (args.waiting !== undefined) docs = docs.filter(d => (d.waits_on !== "") === args.waiting);
      if (args.date_since) docs = docs.filter(d => d.date !== "" && d.date >= args.date_since!);
      if (args.changed_since) {
        const since = Date.parse(`${args.changed_since}T00:00:00Z`);
        docs = docs.filter(
          d => engine.uncommitted(d.relativePath) || Date.parse(engine.lastChanged(d.relativePath) ?? "") >= since,
        );
      }

      if (!docs.length) {
        return { content: [{ type: "text", text: "No documents match the given filters." }] };
      }

      if (args.group_by && args.group_by !== "none") {
        const groups: Record<string, typeof docs> = {};
        for (const d of docs) {
          const key = ((d as unknown as Record<string, unknown>)[args.group_by] as string) || "(none)";
          (groups[key] ??= []).push(d);
        }

        const sections = Object.entries(groups).map(
          ([key, group]) =>
            `## ${key} (${group.length})\n${group
              .map(d => {
                const line = `- **${d.id}** — ${d.title} [${d.status}]`;
                return d.summary ? `${line}\n  ${d.summary}` : line;
              })
              .join("\n")}`,
        );
        return { content: [{ type: "text", text: `Found ${docs.length} documents.\n\n${sections.join("\n\n")}` }] };
      }

      const lines = docs.map(d => {
        const line = `- **${d.id}** (${d.doc_type}, ${d.status}) — ${d.title}`;
        const waits = d.waits_on ? `\n  Waits on: ${d.waits_on}` : "";
        return d.summary ? `${line}\n  ${d.summary}${waits}` : `${line}${waits}`;
      });
      return { content: [{ type: "text", text: `Found ${docs.length} documents.\n\n${lines.join("\n")}` }] };
    },
  });
}
