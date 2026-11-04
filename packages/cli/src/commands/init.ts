/**
 * `init [PATH]` — start a workspace as a copy of the engine's preset (decisions 1 and 7).
 * Refuses a folder that already has `docs-mcp.config.json`: that workspace exists, and
 * `migrate` brings it up to date. A file the folder already has, such as a project's own
 * `AGENTS.md`, stays as it is and is listed as kept.
 */

import { cpSync, existsSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { presetDir } from "@docs-mcp/core/kernel/config/preset.js";
import type { CliIo } from "../main.js";

function presetFiles(root: string): string[] {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile())
    .map(e => relative(root, join(e.parentPath, e.name)).split("\\").join("/"))
    .sort();
}

export function run(args: string[], io: CliIo): number {
  if (args.length > 1 || args[0]?.startsWith("-")) {
    console.error("usage: docs-mcp init [PATH]");
    return 2;
  }
  const target = resolve(io.cwd, args[0] ?? ".");
  if (existsSync(join(target, "docs-mcp.config.json"))) {
    console.error(`docs-mcp init: ${target} already has docs-mcp.config.json; run docs-mcp migrate to update it`);
    return 1;
  }
  const preset = presetDir();
  const lines: string[] = [];
  for (const rel of presetFiles(preset)) {
    if (existsSync(join(target, rel))) {
      lines.push(`  kept   ${rel}`);
      continue;
    }
    cpSync(join(preset, rel), join(target, rel));
    lines.push(`  wrote  ${rel}`);
  }
  process.stdout.write(`Started a workspace in ${target} from the engine's preset:\n${lines.join("\n")}\n`);
  return 0;
}
