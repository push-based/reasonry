import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { SKILLS, getSkillByName } from "@docs-mcp/core/features/skills/index.js";

function renderCatalog(): string {
  const lines = [
    "# Available skills",
    "",
    'Skills are procedural guides for reasoning about this documentation knowledge base. Load one with `get_skill(name="<name>")`. Start with `corpus-navigation` if you are new to the corpus.',
    "",
  ];
  for (const skill of SKILLS) {
    lines.push(`## ${skill.name}`);
    lines.push(skill.description);
    lines.push(`Keywords: ${skill.keywords.join(", ")}`);
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

export function getSkillTool(_engine: Engine): ToolDef {
  return defineTool({
    name: "get_skill",
    description:
      "Get procedural guidance on how to reason about this documentation knowledge base. Call with no arguments to list available skills (the catalog); call with a `name` to load that skill's full guidance. Skills cover navigating the corpus, interpreting governed decisions, and reporting issues. Prefer loading a skill proactively when starting work, not after an error.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    schema: {
      name: z
        .string()
        .optional()
        .describe("The skill to load (e.g. 'corpus-navigation'). Omit to list all available skills."),
    },
    handler: async args => {
      if (!args.name) {
        return { content: [{ type: "text", text: renderCatalog() }] };
      }

      const skill = getSkillByName(args.name);
      if (!skill) {
        const available = SKILLS.map(s => s.name).join(", ");
        return {
          content: [
            {
              type: "text",
              text: `Unknown skill: ${args.name}\n\nAvailable skills: ${available}`,
            },
          ],
          isError: true,
        };
      }

      return { content: [{ type: "text", text: skill.body }] };
    },
  });
}
