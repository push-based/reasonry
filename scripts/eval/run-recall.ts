/**
 * CLI wrapper for the recall harness.
 *
 *   pnpm run eval <gold-set.json> [k]
 *
 * Runs the gold set against the live workspace's search() and prints recall@k / MRR.
 * Advisory only — reads search output, mutates nothing, and is not part of any
 * authoring or CI-gating flow.
 */
import { createEngineFromDir } from "@push-based/wikiphant-host/engine.js";
import { parseConfigFlag } from "@push-based/wikiphant-host/config.js";
import { search } from "@push-based/wikiphant-core/features/search/search.js";
import { computeRecall, formatReport, loadGoldSet } from "./recall-harness.js";

async function main(): Promise<void> {
  const goldPath = process.argv[2];
  if (!goldPath) {
    console.error("usage: pnpm run eval <gold-set.json> [k]");
    process.exit(1);
    return;
  }
  const k = process.argv[3] ? Number(process.argv[3]) : 10;
  if (!Number.isInteger(k) || k <= 0) {
    console.error(`invalid k: ${process.argv[3]}`);
    process.exit(1);
    return;
  }

  const engine = createEngineFromDir(process.cwd(), { configPath: parseConfigFlag(process.argv.slice(2)) });
  const searchConfig = engine.config.search;
  const goldSet = loadGoldSet(goldPath);
  const report = await computeRecall(goldSet, (query, opts) => search(engine, query, searchConfig, opts), k);
  console.log(formatReport(report));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
