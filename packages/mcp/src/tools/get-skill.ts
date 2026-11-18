import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { skillsFor, type Skill } from "@push-based/wikiphant-core/features/skills/index.js";

function renderCatalog(skills: Skill[]): string {
  const lines = [
    "# Available skills",
    "",
    'Skills are procedural guides for working with this documentation knowledge base. Load one with `get_skill(name="<name>")`. Start with `corpus-navigation`.',
    "",
  ];
  for (const skill of skills) {
    lines.push(`## ${skill.name}`);
    lines.push(skill.description);
    lines.push(`Keywords: ${skill.keywords.join(", ")}`);
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

/** `get_skill` for one server: the Keeper server serves every skill, the Reader one fewer. */
export function getSkillTool(engine: Engine, server: "keeper" | "reader" = "keeper"): ToolDef {
  const skills = skillsFor(server);
  return defineTool({
    name: "get_skill",
    description: `Get procedural guidance for working with this documentation knowledge base. Call with no arguments to list the skills; call with a \`name\` to load one. Skills: ${skills.map(s => s.name).join(", ")}. Load \`corpus-navigation\` before you start.`,
    annotations: { readOnlyHint: true, idempotentHint: true },
    schema: {
      name: z
        .string()
        .optional()
        .describe("The skill to load (e.g. 'corpus-navigation'). Omit to list all available skills."),
    },
    handler: async args => {
      if (!args.name) {
        return { content: [{ type: "text", text: renderCatalog(skills) }] };
      }
      const skill = skills.find(s => s.name === args.name);
      if (!skill) {
        return {
          content: [
            {
              type: "text",
              text: `Unknown skill: ${args.name}\n\nAvailable skills: ${skills.map(s => s.name).join(", ")}`,
            },
          ],
          isError: true,
        };
      }
      return { content: [{ type: "text", text: skill.body(engine.config) }] };
    },
  });
}
