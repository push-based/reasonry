#!/usr/bin/env node
/**
 * External Documentation MCP Server — the surface for consuming agents: read-only tools plus report_issue.
 *
 * Path contract: packages/mcp/dist/server-external.js is the `docs-mcp-external` bin and what a
 * consumer registers against; this file stays here and stays a shim over
 * ./serve-external.ts, which the CLI's `serve --external` shares.
 */

import { serveExternal } from "./serve-external.js";

serveExternal({ cwd: process.cwd(), argv: process.argv.slice(2) }).catch(err => {
  console.error("Fatal:", err);
  process.exit(1);
});
