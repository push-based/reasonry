/**
 * `compile [--config=<path>]` — print the workspace configuration the engine runs on, as
 * JSON (decision 8). The engine validates it first, so a printed configuration is one the
 * engine accepts.
 */

import { parseArgs } from "node:util";
import { DocsMcpConfigSchema } from "@docs-mcp/core/kernel/config/schema.js";
import { resolveConfig } from "@docs-mcp/core/kernel/config/resolve.js";
import { discoverConfig } from "@docs-mcp/host/config.js";
import type { CliIo } from "../main.js";

export async function run(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    options: { config: { type: "string" } },
    strict: true,
    allowPositionals: true,
  });
  if (positionals.length) {
    console.error(`docs-mcp compile: unexpected argument "${positionals[0]}"`);
    return 2;
  }
  const { fileConfig, path } = discoverConfig({ cwd: io.cwd, configPath: values.config });
  resolveConfig(io.cwd, fileConfig, path);
  process.stdout.write(`${JSON.stringify(DocsMcpConfigSchema.parse(fileConfig), null, 2)}\n`);
  return 0;
}
