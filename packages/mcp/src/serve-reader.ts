/**
 * Serve the consumer surface over stdio. Never imports the hook loader: this server
 * serves foreign repositories (scripts/__tests__/boundary.test.ts asserts the closure).
 */

import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { parseConfigFlag } from "@push-based/reasonry-host/config.js";
import { ENGINE_INFO } from "./engine-info.js";
import { createEngineFromDir } from "@push-based/reasonry-host/engine.js";
import { createReaderServer } from "./server/reader.js";

export interface ServeOptions {
  cwd: string;
  argv: string[];
}

export async function serveReader({ cwd, argv }: ServeOptions): Promise<void> {
  const engine = createEngineFromDir(cwd, { configPath: parseConfigFlag(argv) });
  const pkg = ENGINE_INFO;

  console.error(`[reasonry-reader] Workspace: ${engine.root}`);
  console.error(`[reasonry-reader] ${pkg.name} v${pkg.version}`);

  serveStdio(() => createReaderServer({ engine, pkg, startDir: cwd }));
  console.error(`reasonry-reader server started (${pkg.name} v${pkg.version})`);
}
