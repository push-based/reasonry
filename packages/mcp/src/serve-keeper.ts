/**
 * Serve the maintainer surface over stdio: discover the workspace, build the engine
 * and the server, print the banner, connect. Shared by the dist entry file
 * (server-keeper.ts) and the CLI's `serve` command.
 */

import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { parseConfigFlag } from "@push-based/reasonry-host/config.js";
import { ENGINE_INFO } from "./engine-info.js";
import { createEngineFromDir } from "@push-based/reasonry-host/engine.js";
import { createKeeperServer } from "./server/keeper.js";
import { typeNames } from "@push-based/reasonry-core/kernel/config/types.js";

export interface ServeOptions {
  cwd: string;
  /** Raw arguments; only `--config=<path>` is read, anything else is ignored. */
  argv: string[];
}

export async function serveKeeper({ cwd, argv }: ServeOptions): Promise<void> {
  const engine = createEngineFromDir(cwd, { configPath: parseConfigFlag(argv) });
  const pkg = ENGINE_INFO;
  const config = engine.config;

  console.error(`[reasonry] Workspace: ${engine.root}`);
  console.error(`[reasonry] ${pkg.name} v${pkg.version}`);
  console.error(`[reasonry] Source root: ${config.roots.source}`);
  console.error(`[reasonry] Wiki root: ${config.roots.wiki}`);
  console.error(`[reasonry] Document types: ${typeNames(config).join(", ")}`);

  serveStdio(() => createKeeperServer({ engine, pkg, startDir: cwd }));
  console.error(`Reasonry Keeper server started (${pkg.name} v${pkg.version})`);
}
