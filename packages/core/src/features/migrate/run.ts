/**
 * `wikiphant migrate`: bring a workspace written for an older contract up to the one this
 * engine reads. Steps run in order over one file view, so each sees what the
 * steps before it planned. A step decides for itself whether it has anything to do, which
 * makes a second run a no-op. Nothing is written unless `execute` is set.
 *
 * A step that needs a human decision asks a question keyed by a document ID or a path.
 * The answers come back in a file (`--answers`), so a migration can be replayed.
 */
import { MigrationFiles, type FileChange } from "./files.js";
import { configFileName } from "./steps/config-file-name.js";
import { explicitConfig } from "./steps/explicit-config.js";
import { typeBlocks } from "./steps/type-blocks.js";
import { initiativePrefix } from "./steps/initiative-prefix.js";
import { flatDecisions } from "./steps/flat-decisions.js";
import { statusSets } from "./steps/status-sets.js";
import { workspaceFiles } from "./steps/workspace-files.js";
import { okfPages } from "./steps/okf-pages.js";
import { okfReservedFiles } from "./steps/okf-reserved-files.js";
import { changelogs } from "./steps/changelogs.js";
import { untypedFiles } from "./steps/untyped-files.js";
import { bareIdLinks } from "./steps/bare-id-links.js";
import { initiativeDomain } from "./steps/initiative-domain.js";
import { plainTypeNames } from "./steps/plain-type-names.js";
import { okfV03 } from "./steps/okf-v0-3.js";
import { okfConcepts } from "./steps/okf-concepts.js";
import { presetReadme } from "./steps/preset-readme.js";
import { agentsMd } from "./steps/agents-md.js";

export interface MigrationQuestion {
  step: string;
  /** A document ID or a workspace-relative path: the key of the answer. */
  key: string;
  question: string;
}

/** Answers by step ID, then by question key. */
export type MigrationAnswers = Record<string, Record<string, string>>;

export interface StepContext {
  /** The recorded answer to a question, if there is one. */
  answer(key: string): string | undefined;
  /** Ask a question this run cannot settle; the step leaves that item unchanged. */
  ask(key: string, question: string): void;
}

export interface MigrationStep {
  id: string;
  title: string;
  run(files: MigrationFiles, ctx: StepContext): void;
}

/**
 * Every step, oldest contract change first. The exception is `config-file-name`: it runs
 * first, because every other step reads the configuration under its current name.
 */
export const MIGRATION_STEPS: readonly MigrationStep[] = [
  configFileName,
  explicitConfig,
  typeBlocks,
  initiativePrefix,
  flatDecisions,
  statusSets,
  workspaceFiles,
  okfPages,
  okfReservedFiles,
  changelogs,
  untypedFiles,
  bareIdLinks,
  initiativeDomain,
  plainTypeNames,
  okfV03,
  okfConcepts,
  presetReadme,
  agentsMd,
];

export interface MigrationReport {
  root: string;
  executed: boolean;
  steps: Array<{ id: string; title: string; changes: FileChange[]; questions: MigrationQuestion[] }>;
}

export function runMigration(
  root: string,
  opts: { execute?: boolean; answers?: MigrationAnswers; steps?: readonly MigrationStep[] } = {},
): MigrationReport {
  const files = new MigrationFiles(root);
  const report: MigrationReport = { root, executed: Boolean(opts.execute), steps: [] };
  for (const step of opts.steps ?? MIGRATION_STEPS) {
    files.step = step.id;
    const questions: MigrationQuestion[] = [];
    const recorded = opts.answers?.[step.id] ?? {};
    const before = files.changes.length;
    step.run(files, {
      answer: key => recorded[key],
      ask: (key, question) => questions.push({ step: step.id, key, question }),
    });
    report.steps.push({ id: step.id, title: step.title, changes: files.changes.slice(before), questions });
  }
  if (opts.execute) files.flush();
  return report;
}

/** Plain-text report: one block per step with something to do, then the open questions. */
export function formatMigrationReport(report: MigrationReport): string {
  const lines: string[] = [];
  const pending = report.steps.filter(s => s.changes.length || s.questions.length);
  if (!pending.length) return "The workspace is up to date. Nothing to migrate.\n";
  lines.push(report.executed ? "Applied:" : "Planned (dry run, nothing written; pass --execute to apply):", "");
  for (const step of pending) {
    lines.push(`${step.id}: ${step.title}`);
    for (const c of step.changes) {
      const target = c.action === "move" ? `${c.path} -> ${c.to}` : c.path;
      lines.push(`  ${c.action.padEnd(6)} ${target}: ${c.summary}`);
    }
    for (const q of step.questions) lines.push(`  ask    ${q.key}: ${q.question}`);
    lines.push("");
  }
  if (report.executed && pending.some(s => s.changes.length)) {
    lines.push(
      "Commit the migration, then add the commit's full hash to .git-blame-ignore-revs, so that " +
        "last-changed dates and stale wiki page warnings skip it: git rev-parse HEAD >> .git-blame-ignore-revs",
      "",
    );
  }
  const questions = pending.flatMap(s => s.questions);
  if (questions.length) {
    lines.push(
      `${questions.length} question(s) need a human decision. Record each answer in a JSON file, ` +
        `{ "<step>": { "<key>": "<answer>" } }, and pass it with --answers. Until then those items stay unchanged.`,
    );
  }
  return `${lines.join("\n")}\n`;
}
