/**
 * The eval workspace and the migration agree (stage 2 of refactor-state.md).
 *
 * 1. evals/workspace/ is the engine's preset plus the test initiative and its raw
 *    material: no other file differs.
 * 2. Migrating the frozen legacy workspace with the recorded answers reproduces
 *    evals/workspace/, except for the files evals/fixtures/legacy-workspace.manual-edits.md
 *    lists, and a second run changes nothing.
 */
import { describe, it, expect, afterAll } from "vitest";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { presetDir } from "@docs-mcp/core/kernel/config/preset.js";
import { runMigration } from "@docs-mcp/core/features/migrate/run.js";

const ROOT = resolve(import.meta.dirname, "..");
const WORKSPACE = join(ROOT, "evals", "workspace");
const LEGACY = join(ROOT, "evals", "fixtures", "legacy-workspace");
const ANSWERS = join(ROOT, "evals", "fixtures", "legacy-workspace.answers.json");
const MANUAL_EDITS = join(ROOT, "evals", "fixtures", "legacy-workspace.manual-edits.md");

/** Generated or per-checkout files that no comparison covers. */
const IGNORED = new Set(["graph.json"]);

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

describe("evals/workspace", () => {
  it("is the preset plus the test initiative, its raw material, and the workspace's wiring", () => {
    const own = (f: string) =>
      f.startsWith("source/initiatives/test-initiative/") ||
      f.startsWith("source/raw/") ||
      f === ".mcp.json" ||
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

    const manual = new Set([...readFileSync(MANUAL_EDITS, "utf-8").matchAll(/^\| `([^`]+)` \|/gm)].map(m => m[1]));
    const added = files(WORKSPACE).filter(f => manual.has(f) && !existsSync(join(copy, f)));
    expect(files(copy)).toEqual(files(WORKSPACE).filter(f => !added.includes(f)));
    expect(differing(copy, WORKSPACE, files(copy)).sort()).toEqual([...manual].filter(f => !added.includes(f)).sort());
  });

  it("changes nothing on a second run", () => {
    expect(runMigration(copy, { answers }).steps.flatMap(s => s.changes)).toEqual([]);
  });
});
