#!/usr/bin/env tsx
/**
 * CLI for the self-consistency reader eval (RFC-KI-0022).
 *
 * A sub-agent cannot be invoked from a node process, so this does not run the reader.
 * It prints the exact dispatches to run and scores the envelopes handed back. The
 * separation is deliberate: the operator controls the tier and the brief, which are the
 * two variables the eval exists to compare.
 *
 *   pnpm exec tsx -C @docs-mcp/source scripts/eval/run-consistency.ts dispatches --arm named
 *   pnpm exec tsx -C @docs-mcp/source scripts/eval/run-consistency.ts score envelopes.json --arm named
 *   pnpm exec tsx -C @docs-mcp/source scripts/eval/run-consistency.ts compare bare.json named.json
 */
import { readFileSync } from "node:fs";
import { basename, extname, resolve } from "node:path";
import {
  loadConsistencyGoldSet,
  scoreCase,
  aggregate,
  formatArmReport,
  formatComparison,
  renderDispatch,
  type GoldDoc,
  type ReaderEnvelope,
} from "./consistency-harness.js";

const GOLD_SET = resolve(process.cwd(), "scripts/eval/consistency-gold-set.json");

function flag(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

/** Envelope files are arrays parallel to the gold set — index i answers case i. */
function loadEnvelopes(path: string, gold: GoldDoc[]): ReaderEnvelope[] {
  const parsed = JSON.parse(readFileSync(resolve(path), "utf-8"));
  if (!Array.isArray(parsed)) {
    throw new Error(`${path}: expected an array of envelopes, one per gold case`);
  }
  if (parsed.length !== gold.length) {
    throw new Error(
      `${path}: ${parsed.length} envelopes for ${gold.length} gold cases. ` +
        `They are matched by position — emit one entry per case, in order, using null for a case you skipped.`,
    );
  }
  return parsed.map(e => (e && Array.isArray(e.findings) ? e : { findings: [] }));
}

function scoreAll(gold: GoldDoc[], envelopes: ReaderEnvelope[], arm: string) {
  return aggregate(
    gold,
    gold.map((g, i) => scoreCase(g, envelopes[i], arm)),
    arm,
  );
}

function main(): void {
  const command = process.argv[2];
  const gold = loadConsistencyGoldSet(flag("gold", GOLD_SET));

  if (command === "dispatches") {
    const arm = flag("arm", "named") === "bare" ? "bare" : "named";
    console.log(`# ${gold.length} dispatches, arm "${arm}"`);
    console.log("# Run each in a FRESH context. Collect the envelopes into a JSON array, in this order.\n");
    gold.forEach((g, i) => {
      console.log(`## [${i}] ${g.file}  (classes: ${g.classes.join(", ")})`);
      console.log(`${renderDispatch(g, arm)}\n`);
    });
    return;
  }

  if (command === "score") {
    const path = process.argv[3];
    if (!path) throw new Error("usage: score <envelopes.json> [--arm <name>]");
    const arm = flag("arm", "unnamed-arm");
    console.log(formatArmReport(scoreAll(gold, loadEnvelopes(path, gold), arm)));
    return;
  }

  if (command === "compare") {
    const [, , , aPath, bPath] = process.argv;
    if (!aPath || !bPath) throw new Error("usage: compare <a.json> <b.json>");
    const label = (p: string) => basename(p, extname(p));
    const a = scoreAll(gold, loadEnvelopes(aPath, gold), label(aPath));
    const b = scoreAll(gold, loadEnvelopes(bPath, gold), label(bPath));
    console.log(formatArmReport(a));
    console.log("");
    console.log(formatArmReport(b));
    console.log("");
    console.log(formatComparison(a, b));
    return;
  }

  console.error("commands: dispatches | score <file> | compare <a> <b>");
  process.exitCode = 1;
}

main();
