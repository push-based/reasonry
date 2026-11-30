/**
 * The `wikiphant` command line: one dispatcher, one module per command.
 *
 *   wikiphant init [PATH]
 *   wikiphant serve [--reader] [--config=<path>]
 *   wikiphant check [--strict]
 *   wikiphant validate [--target=<t>] [--strict] [--dirs=<d>]... [--files [paths...]]
 *   wikiphant graph build
 *   wikiphant upsert --spec=<file> [--execute]
 *   wikiphant viz [--port=<n>]
 *   wikiphant migrate [PATH] [--execute] [--answers=<file>]
 *   wikiphant compile [--initiative=<slug>] [--config=<path>]
 *   wikiphant --version
 *
 * Every command returns an exit code and never calls process.exit, so a piped stdout
 * always flushes: 0 success, 1 findings or failure, 2 usage, 3 a migration question waits
 * for a human answer. The shim at
 * scripts/check.ts routes through here.
 */

import { ConfigError } from "@push-based/wikiphant-core/kernel/config/resolve.js";

export interface CliIo {
  /** The workspace directory: where the config is discovered and paths are relative to. */
  cwd: string;
}

export const USAGE = [
  "usage: wikiphant <command> [options]",
  "",
  "  init [PATH]                               start a workspace as a copy of the engine's preset",
  "  serve [--reader] [--config=<path>]     start the MCP server over stdio (the Keeper server, or the Reader server for consumers)",
  "  check [--strict]                          the one command to run before committing; --strict fails on warnings too",
  "  validate [--target=<t>] [--strict] [--dirs=<d>]...",
  "                                            run the validation cores (target: source | wiki | xrefs | initiative | all)",
  "  validate --files [paths...]               the write-time guard: frontmatter and hooks for the given files, or every uncommitted corpus file",
  "  graph build                               rebuild graph.json and the wiki's index.md files",
  "  upsert --spec=<file> [--execute]          create or update one document from a JSON request, validated before the write",
  "  viz [--port=<n>]                          serve the graph view and status board on 127.0.0.1 (default port 3000)",
  "  migrate [PATH] [--execute] [--answers=<file>]",
  "                                            bring a workspace up to this engine's contract; dry run unless --execute",
  "  compile [--initiative=<slug>] [--config=<path>]",
  "                                            print the workspace configuration as JSON, with one initiative's manifest",
  "  --version                                 print the engine's version",
  "",
].join("\n");

export async function main(argv: string[], io: CliIo = { cwd: process.cwd() }): Promise<number> {
  try {
    return await dispatch(argv, io);
  } catch (err) {
    // A workspace the engine refuses (no config, old version, invalid field) is a finding,
    // not a crash: print the message without a stack.
    if (err instanceof ConfigError) {
      process.stderr.write(`wikiphant: ${err.message}\n`);
      return 1;
    }
    // A flag a command's parseArgs doesn't know is a usage error, not a crash.
    if (
      typeof (err as { code?: unknown }).code === "string" &&
      (err as { code: string }).code.startsWith("ERR_PARSE_ARGS")
    ) {
      process.stderr.write(`wikiphant ${argv[0]}: ${(err as Error).message}\n${commandUsage(argv[0])}`);
      return 2;
    }
    throw err;
  }
}

/** The USAGE lines of one command: its own lines and their indented continuations. */
export function commandUsage(command: string): string {
  const lines = USAGE.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== `  ${command}` && !lines[i].startsWith(`  ${command} `)) continue;
    out.push(lines[i]);
    while (lines[i + 1]?.startsWith("    ")) out.push(lines[++i]);
  }
  return out.length ? `usage: wikiphant\n${out.join("\n")}\n` : USAGE;
}

async function dispatch(argv: string[], io: CliIo): Promise<number> {
  const [command, ...rest] = argv;
  if (command && (rest.includes("--help") || rest.includes("-h"))) {
    process.stdout.write(commandUsage(command));
    return 0;
  }
  switch (command) {
    case "init":
      return (await import("./commands/init.js")).run(rest, io);
    case "serve":
      return (await import("./commands/serve.js")).run(rest, io);
    case "check":
      return (await import("./commands/check.js")).run(rest, io);
    case "validate":
      return (await import("./commands/validate.js")).run(rest, io);
    case "graph":
      return (await import("./commands/graph.js")).run(rest, io);
    case "upsert":
      return (await import("./commands/upsert.js")).run(rest, io);
    case "viz":
      return (await import("./commands/viz.js")).run(rest, io);
    case "migrate":
      return (await import("./commands/migrate.js")).run(rest, io);
    case "compile":
      return (await import("./commands/compile.js")).run(rest, io);
    case "--version":
    case "-v":
      process.stdout.write(`${(await import("@push-based/wikiphant-mcp/engine-info.js")).ENGINE_INFO.version}\n`);
      return 0;
    case "--help":
    case "-h":
    case "help":
      process.stdout.write(USAGE);
      return 0;
    default:
      process.stderr.write(command ? `wikiphant: unknown command "${command}"\n${USAGE}` : USAGE);
      return 2;
  }
}
