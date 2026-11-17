/**
 * `migrate [PATH] [--execute] [--answers=<file>]` — bring a workspace up to the contract
 * this engine reads. Dry run by default. Exit 0 when nothing is left to decide, 3 when a
 * question still needs a human answer, 1 on failure, 2 on usage.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  formatMigrationReport,
  runMigration,
  type MigrationAnswers,
} from "@push-based/wikiphant-core/features/migrate/run.js";
import type { CliIo } from "../main.js";

export async function run(args: string[], io: CliIo): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      options: { execute: { type: "boolean" }, answers: { type: "string" } },
      strict: true,
      allowPositionals: true,
    });
  } catch (err) {
    console.error(`wikiphant migrate: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (positionals.length > 1) {
    console.error("wikiphant migrate: expected at most one workspace path");
    return 2;
  }
  const root = resolve(io.cwd, positionals[0] ?? ".");
  if (!existsSync(root)) {
    console.error(`wikiphant migrate: no such directory: ${root}`);
    return 2;
  }
  let answers: MigrationAnswers = {};
  if (values.answers) {
    try {
      answers = JSON.parse(readFileSync(resolve(io.cwd, values.answers), "utf-8")) as MigrationAnswers;
    } catch (err) {
      console.error(`wikiphant migrate: cannot read answers: ${err instanceof Error ? err.message : String(err)}`);
      return 2;
    }
  }
  try {
    const report = runMigration(root, { execute: values.execute, answers });
    process.stdout.write(formatMigrationReport(report));
    return report.steps.some(s => s.questions.length) ? 3 : 0;
  } catch (err) {
    console.error(`wikiphant migrate: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}
