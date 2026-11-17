/**
 * Workspace discovery: where the config file is and what package this is. The one
 * place that reads argv or looks around a directory for a config; the core receives
 * the results as values.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { ConfigError } from "@push-based/wikiphant-core/kernel/config/resolve.js";

/** The `--config=<path>` flag, if present. Tolerant: unknown flags are ignored. */
export function parseConfigFlag(argv: string[]): string | undefined {
  const { values } = parseArgs({
    args: argv,
    options: { config: { type: "string" } },
    strict: false,
    allowPositionals: true,
  });
  return typeof values.config === "string" ? values.config : undefined;
}

export interface DiscoveredConfig {
  /** Parsed JSON of the config file. */
  fileConfig: unknown;
  /** Absolute path of the file that was read. */
  path: string;
}

/**
 * Resolution order:
 *   1. an explicit path (from `--config=<path>`), resolved against `cwd`
 *   2. wikiphant.config.json in `cwd`
 *   3. .wikiphant.json in `cwd`
 * A workspace without a config file, or with a file that is not valid JSON, is an error:
 * the engine has no default values to fall back on.
 */
export function discoverConfig(o: { cwd: string; configPath?: string }): DiscoveredConfig {
  const candidates = o.configPath
    ? [resolve(o.cwd, o.configPath)]
    : ["wikiphant.config.json", ".wikiphant.json"].map(f => resolve(o.cwd, f));
  const path = candidates.find(c => existsSync(c));
  if (!path) {
    throw new ConfigError(
      o.configPath
        ? `Config file not found: ${candidates[0]}`
        : existsSync(resolve(o.cwd, "docs-mcp.config.json"))
          ? `${resolve(o.cwd)} holds docs-mcp.config.json, the configuration of an earlier engine. Run \`wikiphant migrate\` to upgrade the workspace.`
          : `No wikiphant.config.json in ${resolve(o.cwd)}. A workspace starts as a copy of the preset in @push-based/wikiphant-core/examples/default.`,
    );
  }
  try {
    return { fileConfig: JSON.parse(readFileSync(path, "utf-8")), path };
  } catch (err) {
    throw new ConfigError(`${path}: not valid JSON (${err instanceof Error ? err.message : String(err)})`);
  }
}

/** Name and version from a directory's package.json, with defaults when absent. */
export function readPackageInfo(dir: string): { name: string; version: string } {
  const pkgPath = resolve(dir, "package.json");
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
    return { name: pkg.name ?? "wikiphant", version: pkg.version ?? "0.0.0" };
  }
  return { name: "wikiphant", version: "0.0.0" };
}
