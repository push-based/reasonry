/**
 * Path contract: plugins/kb-kit/hooks/validate-edited-file.mjs spawns this file by path with
 * tsx, and stays quiet if it is missing. The write-time guard itself is
 * `docs-mcp validate --files` (packages/cli/src/commands/validate.ts); this file only routes
 * to it, and is the one allowed mcp-to-cli import (scripts/__tests__/boundary.test.ts).
 */

import { main } from "./main.js";

process.exitCode = await main(["validate", "--files", ...process.argv.slice(2)]);
