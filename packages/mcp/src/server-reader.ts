#!/usr/bin/env node
/**
 * Reader Documentation MCP Server — the surface for consuming agents: read-only tools plus report_issue.
 *
 * Path contract: packages/mcp/dist/server-reader.js is the `wikiphant-reader` bin and what a
 * consumer registers against; this file stays here and stays a shim over
 * ./serve-reader.ts, which the CLI's `serve --reader` shares.
 */

import { serveReader } from "./serve-reader.js";

serveReader({ cwd: process.cwd(), argv: process.argv.slice(2) }).catch(err => {
  console.error("Fatal:", err);
  process.exit(1);
});
