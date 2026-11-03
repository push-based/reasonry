/**
 * Turn a raw config object (the parsed JSON of docs-mcp.config.json, or nothing) into
 * the resolved config an engine runs on: schema defaults applied, roots absolute
 * against the workspace root. Pure; discovery of the file lives in the host.
 */

import { isAbsolute, join } from "node:path";
import { DocsMcpConfigSchema, type DocsMcpConfig } from "./schema.js";

/** Resolved config with roots as absolute paths. */
export interface ResolvedConfig extends Omit<DocsMcpConfig, "roots"> {
  roots: {
    source: string;
    wiki: string;
  };
}

export function resolveConfig(root: string, fileConfig: unknown = {}): ResolvedConfig {
  const parsed = DocsMcpConfigSchema.parse(fileConfig ?? {});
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
