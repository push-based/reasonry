/**
 * Serve the maintainer surface over stdio: discover the workspace, build the engine
 * and the server, print the banner, connect. Shared by the dist entry file
 * (server-internal.ts) and the CLI's `serve` command.
 */

import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { parseConfigFlag } from "@docs-mcp/host/config.js";
import { ENGINE_INFO } from "./engine-info.js";
import { createEngineFromDir } from "@docs-mcp/host/engine.js";
import { createInternalServer } from "./server/internal.js";
import { typeNames } from "@docs-mcp/core/kernel/config/types.js";

export interface ServeOptions {
  cwd: string;
  /** Raw arguments; only `--config=<path>` is read, anything else is ignored. */
  argv: string[];
}

export async function serveInternal({ cwd, argv }: ServeOptions): Promise<void> {
  const engine = createEngineFromDir(cwd, { configPath: parseConfigFlag(argv) });
  const pkg = ENGINE_INFO;
  const config = engine.config;

  console.error(`[docs-mcp] Workspace: ${cwd}`);
  console.error(`[docs-mcp] ${pkg.name} v${pkg.version}`);
  console.error(`[docs-mcp] Source root: ${config.roots.source}`);
  console.error(`[docs-mcp] Wiki root: ${config.roots.wiki}`);
  console.error(`[docs-mcp] Document types: ${typeNames(config).join(", ")}`);

  serveStdio(() => createInternalServer({ engine, pkg }));
  console.error(`docs-mcp server started (${pkg.name} v${pkg.version})`);
}
