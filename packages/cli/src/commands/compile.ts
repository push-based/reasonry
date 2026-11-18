/**
 * `compile [--initiative=<slug>] [--config=<path>]` — print the workspace configuration the
 * engine runs on, as JSON: the same answer as the `get_config` tool. The engine
 * validates it first, so a printed configuration is one the engine accepts.
 */

import { parseArgs } from "node:util";
import { compileConfig } from "@push-based/wikiphant-core/features/config/compile.js";
import { createEngineFromDir } from "@push-based/wikiphant-host/engine.js";
import type { CliIo } from "../main.js";

export async function run(args: string[], io: CliIo): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    options: { config: { type: "string" }, initiative: { type: "string" } },
    strict: true,
    allowPositionals: true,
  });
  if (positionals.length) {
    console.error(`wikiphant compile: unexpected argument "${positionals[0]}"`);
    return 2;
  }
  const engine = createEngineFromDir(io.cwd, { configPath: values.config });
  try {
    process.stdout.write(`${JSON.stringify(compileConfig(engine, values.initiative), null, 2)}\n`);
  } catch (err) {
    console.error(`wikiphant compile: ${(err as Error).message}`);
    return 1;
  }
  return 0;
}
