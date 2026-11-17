import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { compileConfig } from "@push-based/wikiphant-core/features/config/compile.js";

export function getConfigTool(engine: Engine): ToolDef {
  return defineTool({
    name: "get_config",
    description:
      "Get the workspace configuration the engine runs on: document types with their ID rules, folders, statuses, and templates, the wiki page types, search settings, and the list of initiatives. With `initiative`, also that initiative's manifest: its prefix, tags, and domain. The answer matches `wikiphant compile`.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    schema: {
      initiative: z.string().optional().describe("An initiative slug, to add its manifest to the answer."),
    },
    handler: async args => {
      try {
        const compiled = compileConfig(engine, args.initiative);
        return { content: [{ type: "text", text: JSON.stringify(compiled, null, 2) }] };
      } catch (err) {
        return { content: [{ type: "text", text: (err as Error).message }], isError: true };
      }
    },
  });
}
