/**
 * Workspace discovery: where the config file is and what package this is. The one
 * place that reads argv or looks around a directory for a config; the core receives
 * the results as values.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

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
  /** Parsed JSON of the config file, or {} when none was found or the found file was unreadable. */
  fileConfig: unknown;
  /** Absolute path of the file that was read, or null. */
  path: string | null;
}

/**
 * Resolution order:
 *   1. an explicit path (from `--config=<path>`), resolved against `cwd`; must exist
 *   2. docs-mcp.config.json in `cwd`
 *   3. .docs-mcp.json in `cwd`
 *   4. nothing (schema defaults)
 * A discovered file that fails to parse is ignored, as it always was; an explicit one
 * that is missing throws.
 */
export function discoverConfig(o: { cwd: string; configPath?: string }): DiscoveredConfig {
  if (o.configPath) {
    const abs = resolve(o.cwd, o.configPath);
    if (!existsSync(abs)) {
      throw new Error(`Config file not found: ${abs}`);
    }
    return { fileConfig: JSON.parse(readFileSync(abs, "utf-8")), path: abs };
  }
  for (const filename of ["docs-mcp.config.json", ".docs-mcp.json"]) {
    const candidate = resolve(o.cwd, filename);
    if (!existsSync(candidate)) continue;
    try {
      return { fileConfig: JSON.parse(readFileSync(candidate, "utf-8")), path: candidate };
    } catch {
      /* ignore parse errors */
    }
    break;
  }
  return { fileConfig: {}, path: null };
}

/** Name and version from a directory's package.json, with defaults when absent. */
export function readPackageInfo(dir: string): { name: string; version: string } {
  const pkgPath = resolve(dir, "package.json");
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
    return { name: pkg.name ?? "docs-mcp", version: pkg.version ?? "0.0.0" };
  }
  return { name: "docs-mcp", version: "0.0.0" };
}
