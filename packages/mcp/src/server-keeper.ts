#!/usr/bin/env node
/**
 * Documentation MCP Server — maintainer surface (read + mutate).
 *
 * Path contract: the compiled packages/mcp/dist/server-keeper.js is what every deployment's
 * MCP client is registered against, so this file stays here and stays a shim. The
 * work lives in ./serve-keeper.ts, which the CLI's `serve` command shares.
 */

import { serveKeeper } from "./serve-keeper.js";

serveKeeper({ cwd: process.cwd(), argv: process.argv.slice(2) }).catch(err => {
  console.error("Fatal:", err);
  process.exit(1);
});
