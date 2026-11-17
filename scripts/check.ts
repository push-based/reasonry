/**
 * Path contract: `pnpm run check` is `tsx scripts/check.ts`, and the check suite before a
 * commit runs it. The command itself lives at packages/cli/src/commands/check.ts; this file only
 * routes to it.
 */

import { main } from "@push-based/wikiphant/main.js";

process.exitCode = await main(["check", ...process.argv.slice(2)]);
