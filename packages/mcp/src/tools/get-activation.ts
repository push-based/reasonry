import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { activationStanza } from "@push-based/wikiphant-core/features/activation/stanza.js";

export function getActivationTool(engine: Engine): ToolDef {
  return defineTool({
    name: "get_activation",
    description:
      "Get the short stanza to keep in your project's always-loaded instructions file (for example AGENTS.md): when to consult this knowledge base, for the initiatives you name, and where the rest of the rules live. Write it there yourself; this tool changes nothing.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    schema: {
      initiatives: z
        .array(z.string())
        .optional()
        .describe("Initiative slugs your project consumes. Omit for every initiative."),
    },
    handler: async args => {
      try {
        return { content: [{ type: "text", text: activationStanza(engine, args.initiatives) }] };
      } catch (err) {
        return { content: [{ type: "text", text: (err as Error).message }], isError: true };
      }
    },
  });
}
