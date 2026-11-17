import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { search } from "@push-based/wikiphant-core/features/search/search.js";

export function searchTool(engine: Engine): ToolDef {
  const searchConfig = engine.config.search;
  return defineTool({
    name: "search",
    description:
      "Full-text search across all documents. Supports fuzzy matching, context-aware scoring, and native tag filtering. Note: this is a full-text search tool, not an ID resolver. To fetch a document by its exact ID (e.g. DEC-PROJ-0043), use read_document instead.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    schema: {
      query: z.string().describe("Search query text"),
      initiative: z.string().optional().describe("Filter by initiative slug"),
      doc_type: z.string().optional().describe("Filter by document type (decision, question, evidence, wiki, etc.)"),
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
      provenance: z
        .string()
        .optional()
        .describe(
          "Filter by a provenance/* trust tag (native, before-limit filter). Per-initiative values, e.g. provenance/first-party.",
        ),
      tags: z.array(z.string()).optional().describe("Filter by tags (match any)"),
      limit: z.number().optional().default(20).describe("Max results to return (default: 20)"),
      suggest: z.boolean().optional().describe("Return suggestions when no exact match found (default: true)"),
    },
    handler: async args => {
      const results = await search(engine, args.query, searchConfig, {
        initiative: args.initiative,
        docType: args.doc_type,
        status: args.status,
        excludeStatus: args.exclude_status,
        provenance: args.provenance,
        tags: args.tags,
        limit: args.limit,
        suggest: args.suggest,
      });

      if (!results.length) {
        return { content: [{ type: "text", text: `No results found for "${args.query}".` }] };
      }

      const lines = results.map((r, i) => {
        const snippet = r.summary || (r.bodyExcerpt ? r.bodyExcerpt + "…" : "(no summary)");
        const currency = r.currentId ? ` → current: ${r.currentId}` : "";
        return `${i + 1}. **${r.id}** (${r.doc_type}, ${r.status}${currency}) — ${r.title}\n   ${snippet}\n   Score: ${r.score.toFixed(2)}`;
      });
      return { content: [{ type: "text", text: lines.join("\n\n") }] };
    },
  });
}
