/**
 * Build an engine for a workspace directory: discover its config, then hand the core
 * plain values. Every entry point (server, CLI, tests) comes through here.
 */

import { createEngine, type Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import type { HookRegistry } from "@push-based/wikiphant-core/features/hooks/contract.js";
import { discoverConfig } from "./config.js";
import { gitLastChanged, gitUncommitted } from "./git.js";

export interface EngineFromDirOptions {
  /** Explicit config file (the `--config=` value), resolved against `root`. */
  configPath?: string;
  hooks?: HookRegistry;
  committable?: (absPath: string) => boolean;
}

export function createEngineFromDir(root: string, opts: EngineFromDirOptions = {}): Engine {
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
