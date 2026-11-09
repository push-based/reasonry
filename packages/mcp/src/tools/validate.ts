import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { validate, type ValidationResult } from "@docs-mcp/core/features/validate/run.js";
import { loadWorkspaceHooks } from "@docs-mcp/host/hooks-loader.js";
import { validateWidget } from "../ui/validate-widget.js";

/**
 * The validation report as markdown. Shared by the `validate` tool and the CLI's
 * `validate` command, so the two surfaces cannot drift.
 */
export function formatValidationReport(target: string, result: ValidationResult, hostWarnings: string[] = []): string {
  const parts: string[] = [`# Validation Report (${target})`];
  parts.push(`**Valid:** ${result.valid ? "Yes" : "No"}`);
  parts.push(`**Errors:** ${result.totalErrors} | **Warnings:** ${result.totalWarnings}`);

  if (result.source && result.source.issues.length) {
    parts.push("\n## Source Issues");
    for (const issue of result.source.issues) {
      parts.push(
        `- **${issue.file}**: ${issue.errors
          .map(e => `❌ ${e}`)
          .concat(issue.warnings.map(w => `⚠️ ${w}`))
          .join("; ")}`,
      );
    }
  }

  if (result.wiki && result.wiki.issues.length) {
    parts.push("\n## Wiki Issues");
    for (const issue of result.wiki.issues) {
      parts.push(
        `- **${issue.file}**: ${issue.errors
          .map(e => `❌ ${e}`)
          .concat(issue.warnings.map(w => `⚠️ ${w}`))
          .join("; ")}`,
      );
    }
  }

  if (result.xrefs && result.xrefs.issues.length) {
    parts.push("\n## Cross-Reference Issues");
    for (const issue of result.xrefs.issues) {
      parts.push(`- **${issue.file}**: ${issue.severity === "error" ? "❌" : "⚠️"} ${issue.message}`);
    }
  }

  if (result.initiative && result.initiative.issues.length) {
    parts.push("\n## Initiative Manifest Issues");
    for (const issue of result.initiative.issues) {
      parts.push(
        `- **${issue.file}**: ${issue.errors
          .map(e => `❌ ${e}`)
          .concat(issue.warnings.map(w => `⚠️ ${w}`))
          .join("; ")}`,
      );
    }
  }

  if (result.totalErrors === 0 && result.totalWarnings === 0) {
    parts.push("\n✅ All checks passed.");
  }

  for (const w of hostWarnings) parts.push(`\n⚠️ ${w}`);

  return parts.join("\n");
}

export function validateTool(engine: Engine): ToolDef {
  return defineTool({
    name: "validate",
    description:
      "Run validation checks on source documents, wiki pages, or cross-references. Returns structured errors and warnings.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    ui: { resourceUri: "ui://docs-mcp/validate", html: validateWidget },
    schema: {
      target: z
        .enum(["source", "wiki", "xrefs", "initiative", "all"])
        .default("all")
        .describe("What to validate ('initiative' checks each initiative.json manifest)"),
      strict: z.boolean().optional().default(false).describe("Treat warnings as errors"),
      dirs: z
        .array(z.string())
        .optional()
        .describe(
          'Restrict the scan to these directories, relative to the workspace root (e.g. ["source/initiatives/my-initiative/decisions"]). Valid only with target source, wiki, or xrefs.',
        ),
    },
    handler: async args => {
      // Instance hooks (RFC-KI-0038) are loaded per call, never at server startup, so an
      // edited module is picked up here and a broken one is reported on its manifest.
      const { registry, committable, warnings: hostWarnings } = await loadWorkspaceHooks(engine);
      const result = await validate(engine, args.target, {
        strict: args.strict,
        dirs: args.dirs,
        hooks: registry,
        committable,
      });

      return { content: [{ type: "text", text: formatValidationReport(args.target, result, hostWarnings) }] };
    },
  });
}
