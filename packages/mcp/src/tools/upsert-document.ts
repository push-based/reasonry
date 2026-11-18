import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { upsertDocument, type UpsertResult } from "@push-based/wikiphant-core/features/documents/upsert.js";
import { loadWorkspaceHooks } from "@push-based/wikiphant-host/hooks-loader.js";

/**
 * The upsert report as markdown. Shared by the `upsert_document` tool and the CLI's
 * `upsert` command, so the two surfaces cannot drift.
 */
export function formatUpsertResult(result: UpsertResult, hostWarnings: string[] = []): string {
  const refused = result.errors.length > 0;
  const verb = result.action === "create" ? "Created" : "Updated";
  const status = refused
    ? `❌ Refused: ${result.errors.length} error(s); nothing was written`
    : result.executed
      ? `✅ ${verb}`
      : result.changes.length
        ? "🔍 Preview (dry run)"
        : "🔍 Preview (dry run): no changes";
  const idNote = result.idProvisional
    ? " _(provisional — not reserved; re-run with execute:true one document at a time)_"
    : "";
  const parts = [status, "", `**ID:** ${result.id}${idNote}`, `**File:** ${result.filePath}`];

  parts.push("", "**Changes:**");
  if (result.changes.length) for (const c of result.changes) parts.push(`- ${c}`);
  else parts.push("- none; the document is already as requested");

  if (result.errors.length) {
    parts.push("", "**Errors:**");
    for (const e of result.errors) parts.push(`- ❌ ${e}`);
  }
  if (result.warnings.length) {
    parts.push("", "**Warnings:**");
    for (const w of result.warnings) parts.push(`- ⚠️ ${w}`);
  }
  for (const w of hostWarnings) parts.push("", `⚠️ ${w}`);

  if (!result.executed) parts.push("", "```markdown", result.content.replace(/\n$/, ""), "```");
  return parts.join("\n");
}

export function upsertDocumentTool(engine: Engine): ToolDef {
  return defineTool({
    name: "upsert_document",
    description:
      "Create a document (type, initiative, title) or update one (id) from structured input: merged frontmatter, body sections by heading, or data rendered by the initiative's format hook. The result is validated like `check`; errors refuse the write. Dry-run by default. Before you change the corpus, load the `corpus-maintenance` skill with `get_skill`.",
    annotations: { idempotentHint: true },
    schema: {
      id: z.string().optional().describe("Document to update. Omit to create."),
      type: z.string().optional().describe("Create only: document type, any type `get_config` lists except report"),
      name: z.string().optional().describe("Create only, for a type with named IDs: the name part, such as `roadmap`"),
      initiative: z.string().optional().describe("Create only: initiative slug"),
      title: z.string().optional().describe("Required to create. On update, replaces the title and the H1."),
      frontmatter: z
        .record(z.string(), z.unknown())
        .optional()
        .describe(
          "Frontmatter keys to set (merged); null removes a key. id, doc_type, initiative, and status cannot be set here.",
        ),
      sections: z
        .record(z.string(), z.string().nullable())
        .optional()
        .describe(
          "Body sections by H2 heading: markdown to set, null to remove. Unnamed sections are kept. Not with data.",
        ),
      data: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("Structured body for the type's format hook; parsed back and must round-trip. Not with sections."),
      execute: z.boolean().optional().default(false).describe("Write the file (default: dry run / preview)"),
    },
    handler: async args => {
      try {
        // Instance hooks are loaded per call, never at server startup, so an edited
        // format or validate hook is picked up here.
        const { registry, committable, warnings } = await loadWorkspaceHooks(engine);
        const result = await upsertDocument(engine, {
          id: args.id,
          type: args.type,
          name: args.name,
          initiative: args.initiative,
          title: args.title,
          frontmatter: args.frontmatter,
          sections: args.sections,
          data: args.data,
          execute: args.execute,
          hooks: registry,
          committable,
        });
        return {
          content: [{ type: "text", text: formatUpsertResult(result, warnings) }],
          isError: result.errors.length > 0,
        };
      } catch (err) {
        return { content: [{ type: "text", text: `Upsert error: ${(err as Error).message}` }], isError: true };
      }
    },
  });
}
