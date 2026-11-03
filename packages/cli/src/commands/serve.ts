import type { CliIo } from "../main.js";

/**
 * `serve [--external] [--config=<path>]`. Parsing is tolerant on purpose: a client
 * registration may pass a flag this version does not know, and the servers always
 * ignored those. The raw arguments go through so `--config=` is read exactly as the
 * dist entry files read it.
 */
export async function run(args: string[], io: CliIo): Promise<number> {
  const external = args.includes("--external");
  const argv = args.filter(a => a !== "--external");
  if (external) {
    const { serveExternal } = await import("@docs-mcp/mcp/serve-external.js");
    await serveExternal({ cwd: io.cwd, argv });
  } else {
    const { serveInternal } = await import("@docs-mcp/mcp/serve-internal.js");
    await serveInternal({ cwd: io.cwd, argv });
  }
  return 0;
}
