/**
 * `graph build` — rebuild graph.json, exactly as the `rebuild_graph` tool does.
 */

import { parseArgs } from "node:util";
import { rebuildGraph } from "@docs-mcp/core/features/graph/build.js";
import { invalidateCache } from "@docs-mcp/core/features/documents/store.js";
import { invalidateIndex } from "@docs-mcp/core/features/search/search.js";
import { loadWorkspaceHooks } from "@docs-mcp/host/hooks-loader.js";
import { createEngineFromDir } from "@docs-mcp/host/engine.js";
import { formatRebuildResult } from "@docs-mcp/mcp/tools/rebuild-graph.js";
import type { CliIo } from "../main.js";

export async function run(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    options: { config: { type: "string" } },
    strict: true,
    allowPositionals: true,
  });
  if (positionals[0] !== "build" || positionals.length !== 1) {
    console.error(`docs-mcp graph: expected "build" (got "${positionals.join(" ")}")`);
    return 2;
  }
  const engine = createEngineFromDir(io.cwd, { configPath: values.config });
  try {
    const { registry, committable, warnings } = await loadWorkspaceHooks(engine);
    const result = await rebuildGraph(engine, { hooks: registry, committable });
    invalidateCache(engine);
    invalidateIndex(engine);
    console.log(formatRebuildResult(result, registry, warnings));
    return 0;
  } catch (err) {
    console.error(`Graph rebuild error: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}
