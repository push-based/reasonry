/**
 * Workspace discovery: where the config file is and what package this is. The one
 * place that reads argv or looks around a directory for a config; the core receives
 * the results as values.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { ConfigError } from "@push-based/reasonry-core/kernel/config/resolve.js";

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

/** The config file names, in the order discovery tries them. */
const CONFIG_FILES = ["reasonry.config.json", ".reasonry.json"];

/** The names the file had under the engine's earlier names. `reasonry migrate` renames them. */
const EARLIER_CONFIG_FILES = ["wikiphant.config.json", ".wikiphant.json", "docs-mcp.config.json", ".docs-mcp.json"];

export interface DiscoveredConfig {
  /** Parsed JSON of the config file. */
  fileConfig: unknown;
  /** Absolute path of the file that was read. */
  path: string;
}

/**
 * Resolution order:
 *   1. an explicit path (from `--config=<path>`), resolved against `cwd`
 *   2. reasonry.config.json in `cwd`
 *   3. .reasonry.json in `cwd`
 * A workspace without a config file, or with a file that is not valid JSON, is an error:
 * the engine has no default values to fall back on.
 */
export function discoverConfig(o: { cwd: string; configPath?: string }): DiscoveredConfig {
  const candidates = o.configPath ? [resolve(o.cwd, o.configPath)] : CONFIG_FILES.map(f => resolve(o.cwd, f));
  const path = candidates.find(c => existsSync(c));
  if (!path) {
    const earlier = EARLIER_CONFIG_FILES.find(f => existsSync(resolve(o.cwd, f)));
    throw new ConfigError(
      o.configPath
        ? `Config file not found: ${candidates[0]}`
        : earlier
          ? `${resolve(o.cwd)} holds ${earlier}, the configuration of an earlier engine. Run \`reasonry migrate\` to upgrade the workspace.`
          : `No reasonry.config.json in ${resolve(o.cwd)}. A workspace starts as a copy of the preset in @push-based/reasonry-core/examples/default.`,
    );
  }
  try {
    return { fileConfig: JSON.parse(readFileSync(path, "utf-8")), path };
  } catch (err) {
    throw new ConfigError(`${path}: not valid JSON (${err instanceof Error ? err.message : String(err)})`);
  }
}

/** The folder that holds a knowledge base kept inside another repository. */
const NESTED_WORKSPACE_DIR = "reasonry";

/**
 * The workspace for a command or a server that starts in `cwd`: `cwd` when it holds a config
 * file, otherwise its `reasonry` folder when that one does. A knowledge base kept inside
 * another repository is found from the repository's root this way, with no search and no file
 * that points to it. With neither, the answer is `cwd`, and `discoverConfig` reports the
 * missing file.
 */
export function findWorkspaceDir(cwd: string): string {
  const hasConfig = (dir: string) => CONFIG_FILES.some(f => existsSync(resolve(dir, f)));
  const nested = resolve(cwd, NESTED_WORKSPACE_DIR);
  return !hasConfig(cwd) && hasConfig(nested) ? nested : cwd;
}

/** Name and version from a directory's package.json, with defaults when absent. */
export function readPackageInfo(dir: string): { name: string; version: string } {
  const pkgPath = resolve(dir, "package.json");
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
    return { name: pkg.name ?? "reasonry", version: pkg.version ?? "0.0.0" };
  }
  return { name: "reasonry", version: "0.0.0" };
}
