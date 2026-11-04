/**
 * The `docs-mcp` command line: one dispatcher, one module per command.
 *
 *   docs-mcp serve [--external] [--config=<path>]
 *   docs-mcp check [--strict]
 *   docs-mcp validate [--target=<t>] [--strict] [--dirs=<d>]... [--files [paths...]]
 *   docs-mcp graph build
 *   docs-mcp upsert --spec=<file> [--execute]
 *   docs-mcp viz [--port=<n>]
 *   docs-mcp migrate [PATH] [--execute] [--answers=<file>]
 *   docs-mcp compile [--config=<path>]
 *
 * Every command returns an exit code and never calls process.exit, so a piped stdout
 * always flushes: 0 success, 1 findings or failure, 2 usage, 3 a migration question waits
 * for a human answer. The shims at
 * scripts/check.ts and packages/cli/src/validate-file.ts route through here, which is what
 * keeps the pre-commit hook and the write-time guard on one code path.
 */

import { ConfigError } from "@docs-mcp/core/kernel/config/resolve.js";

export interface CliIo {
  /** The workspace directory: where the config is discovered and paths are relative to. */
  cwd: string;
  /** The Node binary, for the artifact verifier `check` spawns. */
  execPath: string;
}

export const USAGE = [
  "usage: docs-mcp <command> [options]",
  "",
  "  serve [--external] [--config=<path>]     start the MCP server over stdio (maintainer surface, or the read-only external one)",
  "  check [--strict]                          the one command to run before committing; --strict fails on warnings too",
  "  validate [--target=<t>] [--strict] [--dirs=<d>]...",
  "                                            run the validation cores (target: source | wiki | xrefs | initiative | all)",
  "  validate --files [paths...]               the write-time guard: frontmatter and hooks for the given files, or every uncommitted corpus file",
  "  graph build                               rebuild graph.json",
  "  upsert --spec=<file> [--execute]          create or update one document from a JSON request, validated before the write",
  "  viz [--port=<n>]                          serve the graph view and status board on 127.0.0.1 (default port 3000)",
  "  migrate [PATH] [--execute] [--answers=<file>]",
  "                                            bring a workspace up to this engine's contract; dry run unless --execute",
  "  compile [--config=<path>]                 print the validated workspace configuration as JSON",
  "",
].join("\n");

export async function main(
  argv: string[],
  io: CliIo = { cwd: process.cwd(), execPath: process.execPath },
): Promise<number> {
  try {
    return await dispatch(argv, io);
  } catch (err) {
    // A workspace the engine refuses (no config, old version, invalid field) is a finding,
    // not a crash: print the message without a stack.
    if (err instanceof ConfigError) {
      process.stderr.write(`docs-mcp: ${err.message}\n`);
      return 1;
    }
    throw err;
  }
}

async function dispatch(argv: string[], io: CliIo): Promise<number> {
  const [command, ...rest] = argv;
  switch (command) {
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
    case "--help":
    case "-h":
    case "help":
      process.stdout.write(USAGE);
      return 0;
    default:
      process.stderr.write(command ? `docs-mcp: unknown command "${command}"\n${USAGE}` : USAGE);
      return 2;
  }
}
