/**
 * CLI wrapper for the snapshot harness.
 *
 *   pnpm run snapshot > before.json     # then move the code
 *   pnpm run snapshot > after.json
 *   diff before.json after.json        # empty ⇒ behaviour-neutral
 *
 * stdout carries the JSON and nothing else — the run summary goes to stderr, because it
 * contains a duration and a byte count that would break the very byte-identity the file
 * exists to demonstrate.
 */
import { captureSnapshot } from "./snapshot-harness.js";

async function main(): Promise<void> {
  const started = Date.now();
  const snapshot = await captureSnapshot();
  const json = JSON.stringify(snapshot, null, 2);
  process.stdout.write(`${json}\n`);
  console.error(
    `snapshot: ${Object.keys(snapshot).length} probes, ${Buffer.byteLength(json, "utf8")} bytes, ${Date.now() - started}ms`,
  );
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  process.exit(1);
});
