/**
 * The workspace configuration as the engine runs on it (decisions 8, 10, 18, and 29): the
 * validated `docs-mcp.config.json` with its roots relative to the workspace, the list of
 * initiatives, and, for one initiative, its manifest. `docs-mcp compile` prints it and the
 * `get_config` tool returns it, so the two answers are the same.
 */
import type { Engine } from "../../kernel/engine.js";
import type { DocsMcpConfig, InitiativeConfig } from "../../kernel/config/schema.js";
import { getInitiativeSlugs } from "../../kernel/fs/walk.js";

export interface CompiledConfig {
  config: DocsMcpConfig;
  initiatives: string[];
  manifest?: InitiativeConfig;
}

export function compileConfig(engine: Engine, initiative?: string): CompiledConfig {
  const { roots } = engine.config;
  const relRoots = { source: engine.relativePath(roots.source), wiki: engine.relativePath(roots.wiki) };
  // Same keys in the same order as the file, roots relative to the workspace again.
  const config = Object.fromEntries(
    Object.entries(engine.config).map(([k, v]) => [k, k === "roots" ? relRoots : v]),
  ) as DocsMcpConfig;
  const initiatives = getInitiativeSlugs(engine);
  if (initiative === undefined) return { config, initiatives };
  if (!initiatives.includes(initiative)) {
    throw new Error(`No initiative "${initiative}". Initiatives: ${initiatives.join(", ") || "(none)"}`);
  }
  const load = engine.manifest(initiative);
  if (!load.config) throw new Error(`The manifest of "${initiative}" is invalid: ${load.diagnostics.join("; ")}`);
  return { config, initiatives, manifest: load.config };
}
