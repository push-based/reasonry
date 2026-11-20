/**
 * Build an engine for the workspace in a directory, or in its `wikiphant` folder: discover
 * the config, then hand the core plain values. Every entry point (server, CLI, tests) comes
 * through here, so each of them finds a knowledge base kept inside another repository from
 * that repository's root.
 */

import { createEngine, type Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import type { HookRegistry } from "@push-based/wikiphant-core/features/hooks/contract.js";
import { discoverConfig, findWorkspaceDir } from "./config.js";
import { gitLastChanged, gitUncommitted } from "./git.js";

export interface EngineFromDirOptions {
  /** Explicit config file (the `--config=` value), resolved against `dir`, which is then the workspace. */
  configPath?: string;
  hooks?: HookRegistry;
  committable?: (absPath: string) => boolean;
}

export function createEngineFromDir(dir: string, opts: EngineFromDirOptions = {}): Engine {
  const root = opts.configPath ? dir : findWorkspaceDir(dir);
  const { fileConfig, path } = discoverConfig({ cwd: root, configPath: opts.configPath });
  const engine: Engine = createEngine({
    root,
    config: fileConfig,
    configSource: path,
    hooks: opts.hooks,
    committable: opts.committable,
    // The corpus roots are known only after the config resolves, hence the late lookup.
    lastChanged: gitLastChanged(root, () =>
      [engine.sourceRoot, engine.config.roots.wiki].map(p => engine.relativePath(p) || "."),
    ),
    uncommitted: gitUncommitted(root),
  });
  return engine;
}
