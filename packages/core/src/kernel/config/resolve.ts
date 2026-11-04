/**
 * Turn a raw config object (the parsed JSON of docs-mcp.config.json) into the resolved
 * config an engine runs on: version checked, schema enforced, roots absolute against the
 * workspace root. Pure; discovery of the file lives in the host.
 */

import { isAbsolute, join } from "node:path";
import { CONFIG_VERSION, DocsMcpConfigSchema, type DocsMcpConfig } from "./schema.js";

/** Resolved config with roots as absolute paths. */
export interface ResolvedConfig extends Omit<DocsMcpConfig, "roots"> {
  roots: {
    source: string;
    wiki: string;
  };
}

/** A configuration the engine refuses to run on. The message names the file and the field. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

/**
 * The version is checked before the schema, so a workspace written for another contract
 * gets "migrate" or "upgrade" instead of a list of unknown fields.
 */
export function resolveConfig(root: string, fileConfig: unknown, source = "docs-mcp.config.json"): ResolvedConfig {
  if (typeof fileConfig !== "object" || fileConfig === null || Array.isArray(fileConfig)) {
    throw new ConfigError(`${source}: expected a JSON object`);
  }
  const version = (fileConfig as { version?: unknown }).version;
  if (version === undefined || (typeof version === "number" && version < CONFIG_VERSION)) {
    throw new ConfigError(
      `${source}: the workspace uses configuration version ${version ?? "0 (no version field)"}, ` +
        `and this engine reads version ${CONFIG_VERSION}. Run \`docs-mcp migrate\` to upgrade the workspace.`,
    );
  }
  if (typeof version === "number" && version > CONFIG_VERSION) {
    throw new ConfigError(
      `${source}: the workspace uses configuration version ${version}, ` +
        `and this engine reads version ${CONFIG_VERSION}. Upgrade docs-mcp.`,
    );
  }
  const result = DocsMcpConfigSchema.safeParse(fileConfig);
  if (!result.success) {
    const issues = result.error.issues.map(i => {
      const keys = i.code === "unrecognized_keys" ? i.keys : [];
      const at = [...i.path, ...(keys.length === 1 ? keys : [])].join(".") || "(root)";
      return `  ${at}: ${i.message}`;
    });
    throw new ConfigError(`${source} is invalid:\n${issues.join("\n")}`);
  }
  const parsed = result.data;
  const abs = (p: string): string => (isAbsolute(p) ? p : join(root, p));
  // Spread first, then override roots in place: the `docs://config` resource
  // serializes this object, and its key order is part of what a client sees.
  return {
    ...parsed,
    roots: {
      source: abs(parsed.roots.source),
      wiki: abs(parsed.roots.wiki),
    },
  };
}
