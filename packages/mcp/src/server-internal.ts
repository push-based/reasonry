#!/usr/bin/env node
/**
 * Documentation MCP Server — maintainer surface (read + mutate).
 *
 * Path contract: the compiled packages/mcp/dist/server-internal.js is what every deployment's
 * MCP client is registered against, so this file stays here and stays a shim. The
 * work lives in ./serve-internal.ts, which the CLI's `serve` command shares.
 */

import { serveInternal } from "./serve-internal.js";

serveInternal({ cwd: process.cwd(), argv: process.argv.slice(2) }).catch(err => {
  console.error("Fatal:", err);
  process.exit(1);
});
