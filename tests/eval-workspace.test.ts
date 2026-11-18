/**
 * The eval workspace and the migration agree.
 *
 * 1. evals/workspace/ is the engine's preset plus the test initiative and its raw
 *    material: no other file differs.
 * 2. Migrating the frozen legacy workspace with the recorded answers reproduces
 *    evals/workspace/, except for the files evals/fixtures/legacy-workspace.manual-edits.md
 *    lists, and a second run changes nothing.
 * 3. A legacy initiative copied into a migrated workspace migrates the same way:
 *    `migrate` on the workspace root covers it, with no initiative mode.
 */
import { describe, it, expect, afterAll } from "vitest";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { presetDir } from "@push-based/wikiphant-core/kernel/config/preset.js";
import { runMigration } from "@push-based/wikiphant-core/features/migrate/run.js";

const ROOT = resolve(import.meta.dirname, "..");
const WORKSPACE = join(ROOT, "evals", "workspace");
const LEGACY = join(ROOT, "evals", "fixtures", "legacy-workspace");
const ANSWERS = join(ROOT, "evals", "fixtures", "legacy-workspace.answers.json");
const MANUAL_EDITS = join(ROOT, "evals", "fixtures", "legacy-workspace.manual-edits.md");

/** Generated or per-checkout files that no comparison covers. */
const IGNORED = new Set(["graph.json", "id-renames.md"]);

function files(dir: string): string[] {
  const out: string[] = [];
  const walk = (abs: string) => {
    for (const e of readdirSync(abs, { withFileTypes: true })) {
      const full = join(abs, e.name);
      if (e.isDirectory()) walk(full);
      else out.push(relative(dir, full).split("\\").join("/"));
    }
  };
  walk(dir);
  return out.filter(f => !IGNORED.has(f) && !f.endsWith(".gitkeep")).sort();
}

/** File content for comparison: JSON parsed, so formatting never counts as a difference. */
function content(dir: string, rel: string): unknown {
  const text = readFileSync(join(dir, rel), "utf-8");
  return rel.endsWith(".json") ? JSON.parse(text) : text;
}

const differing = (a: string, b: string, paths: string[]) =>
  paths.filter(p => JSON.stringify(content(a, p)) !== JSON.stringify(content(b, p)));

/**
 * `dir` equals evals/workspace except for the manual edits: it lacks the files they add and keeps
 * the ones they delete. `same` names the edited files that `dir` took from evals/workspace.
 */
function expectWorkspaceExceptManualEdits(dir: string, same: string[] = []) {
  const manual = new Set([...readFileSync(MANUAL_EDITS, "utf-8").matchAll(/^\| `([^`]+)` \|/gm)].map(m => m[1]));
  const added = files(WORKSPACE).filter(f => manual.has(f) && !existsSync(join(dir, f)));
  const deleted = files(dir).filter(f => manual.has(f) && !existsSync(join(WORKSPACE, f)));
  const common = files(dir).filter(f => !deleted.includes(f));
  expect(common).toEqual(files(WORKSPACE).filter(f => !added.includes(f)));
  const changed = [...manual].filter(f => common.includes(f) && !same.includes(f));
  expect(differing(dir, WORKSPACE, common).sort()).toEqual(changed.sort());
}

describe("evals/workspace", () => {
  it("is the preset plus the test initiative, its raw material, and the workspace's wiring", () => {
    const own = (f: string) =>
      f.startsWith("source/initiatives/test-initiative/") ||
      f.startsWith("source/raw/") ||
      f === ".claude/settings.json";
    const workspace = files(WORKSPACE).filter(f => !own(f));
    const preset = files(presetDir());
    expect(workspace).toEqual(preset);
    expect(differing(WORKSPACE, presetDir(), preset)).toEqual([]);
  });
});

describe("the legacy workspace migration", () => {
  const copy = join(realpathSync(mkdtempSync(join(tmpdir(), "legacy-ws-"))), "ws");
  cpSync(LEGACY, copy, { recursive: true });
  afterAll(() => rmSync(resolve(copy, ".."), { recursive: true, force: true }));
  const answers = JSON.parse(readFileSync(ANSWERS, "utf-8"));

  it("answers every question and reproduces evals/workspace except the recorded manual edits", () => {
    const report = runMigration(copy, { execute: true, answers });
    expect(report.steps.flatMap(s => s.questions)).toEqual([]);
    expectWorkspaceExceptManualEdits(copy);
  });

  it("changes nothing on a second run", () => {
    expect(runMigration(copy, { answers }).steps.flatMap(s => s.changes)).toEqual([]);
  });
});

describe("a legacy initiative copied into a migrated workspace", () => {
  const copy = join(realpathSync(mkdtempSync(join(tmpdir(), "legacy-init-"))), "ws");
  const initiative = join("source", "initiatives", "test-initiative");
  cpSync(WORKSPACE, copy, { recursive: true });
  rmSync(join(copy, initiative), { recursive: true });
  cpSync(join(LEGACY, initiative), join(copy, initiative), { recursive: true });
  afterAll(() => rmSync(resolve(copy, ".."), { recursive: true, force: true }));

  it("migrates with the recorded answers to the initiative in evals/workspace", () => {
    const answers = JSON.parse(readFileSync(ANSWERS, "utf-8"));
    const report = runMigration(copy, { execute: true, answers });
    expect(report.steps.flatMap(s => s.questions)).toEqual([]);
    expectWorkspaceExceptManualEdits(copy, ["wikiphant.config.json"]);
  });
});
