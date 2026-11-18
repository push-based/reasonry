import type { CliIo } from "../main.js";

/**
 * `serve [--reader] [--config=<path>]`. Parsing is tolerant on purpose: a client
 * registration may pass a flag this version does not know, and the servers always
 * ignored those. The raw arguments go through so `--config=` is read exactly as the
 * dist entry files read it.
 */
export async function run(args: string[], io: CliIo): Promise<number> {
  const reader = args.includes("--reader");
  const argv = args.filter(a => a !== "--reader");
  if (reader) {
    const { serveReader } = await import("@push-based/wikiphant-mcp/serve-reader.js");
    await serveReader({ cwd: io.cwd, argv });
  } else {
    const { serveKeeper } = await import("@push-based/wikiphant-mcp/serve-keeper.js");
    await serveKeeper({ cwd: io.cwd, argv });
  }
  return 0;
}
