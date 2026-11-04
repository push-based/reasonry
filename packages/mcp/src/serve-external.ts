/**
 * Serve the consumer surface over stdio. Never imports the hook loader: this server
 * serves foreign repositories (scripts/__tests__/boundary.test.ts asserts the closure).
 */

import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { parseConfigFlag } from "@docs-mcp/host/config.js";
import { ENGINE_INFO } from "./engine-info.js";
import { createEngineFromDir } from "@docs-mcp/host/engine.js";
import { createExternalServer } from "./server/external.js";

export interface ServeOptions {
  cwd: string;
  argv: string[];
}

export async function serveExternal({ cwd, argv }: ServeOptions): Promise<void> {
  const engine = createEngineFromDir(cwd, { configPath: parseConfigFlag(argv) });
  const pkg = ENGINE_INFO;

  console.error(`[docs-mcp-external] Workspace: ${cwd}`);
  console.error(`[docs-mcp-external] ${pkg.name} v${pkg.version}`);

  serveStdio(() => createExternalServer({ engine, pkg }));
  console.error(`docs-mcp-external server started (${pkg.name} v${pkg.version})`);
}
