import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { rebuildGraph } from "@push-based/wikiphant-core/features/graph/build.js";
import { invalidateCache } from "@push-based/wikiphant-core/features/documents/store.js";
import { invalidateIndex } from "@push-based/wikiphant-core/features/search/search.js";
import { loadWorkspaceHooks } from "@push-based/wikiphant-host/hooks-loader.js";
import type { HookRegistry } from "@push-based/wikiphant-core/features/hooks/contract.js";

/** The rebuild summary. Shared by the `rebuild_graph` tool and the CLI's `graph build`. */
export function formatRebuildResult(
  result: { nodeCount: number; edgeCount: number; schemaVersion: number; indexFiles?: number },
  registry: HookRegistry,
  warnings: string[],
): string {
  const lines = [
    // The schema version is reported because it is the thing a deployment
    // upgrading its engine needs to see change: a graph.json without the
    // current stamp is refused by every reader until this tool runs.
    `✅ Graph rebuilt: ${result.nodeCount} nodes, ${result.edgeCount} edges. Graph schema v${result.schemaVersion}.`,
  ];
  if (result.indexFiles) lines.push(`Wiki index.md files written: ${result.indexFiles}.`);
  const loaded = [...registry.values()].filter(e => e.state === "loaded").map(e => e.slug);
  if (loaded.length) {
    lines.push(
      `Hook modules loaded for: ${loaded.join(", ")}. An edited module is re-imported on the next rebuild; a helper file it imports needs a server restart.`,
    );
  }
  for (const w of warnings) lines.push(`⚠️ ${w}`);
  return lines.join("\n");
}

export function rebuildGraphTool(engine: Engine): ToolDef {
  return defineTool({
    name: "rebuild_graph",
    description:
      "Rebuild the knowledge graph (graph.json) from all source and wiki documents, and write the wiki's index.md files from its pages. Idempotent.",
    annotations: { idempotentHint: true },
    schema: {},
    handler: async () => {
      try {
        // Instance hooks are loaded per call, never at server startup.
        const { registry, committable, warnings } = await loadWorkspaceHooks(engine);
        const result = await rebuildGraph(engine, { hooks: registry, committable });
        invalidateCache(engine);
        invalidateIndex(engine);
        return { content: [{ type: "text", text: formatRebuildResult(result, registry, warnings) }] };
      } catch (err) {
        return { content: [{ type: "text", text: `Graph rebuild error: ${(err as Error).message}` }], isError: true };
      }
    },
  });
}
