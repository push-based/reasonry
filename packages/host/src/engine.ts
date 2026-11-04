/**
 * Build an engine for a workspace directory: discover its config, then hand the core
 * plain values. Every entry point (server, CLI, tests) comes through here.
 */

import { createEngine, type Engine } from "@docs-mcp/core/kernel/engine.js";
import type { HookRegistry } from "@docs-mcp/core/features/hooks/contract.js";
import { discoverConfig } from "./config.js";

export interface EngineFromDirOptions {
  /** Explicit config file (the `--config=` value), resolved against `root`. */
  configPath?: string;
  hooks?: HookRegistry;
  committable?: (absPath: string) => boolean;
}

export function createEngineFromDir(root: string, opts: EngineFromDirOptions = {}): Engine {
  const { fileConfig, path } = discoverConfig({ cwd: root, configPath: opts.configPath });
  return createEngine({
    root,
    config: fileConfig,
    configSource: path,
    hooks: opts.hooks,
    committable: opts.committable,
  });
}
