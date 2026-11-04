import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { presetConfig } from "@docs-mcp/test-utils";
import { MigrationFiles } from "../files.js";
import { formatMigrationReport, runMigration, type MigrationStep } from "../run.js";
import { explicitLegacyConfig } from "../steps/explicit-config.js";
import { DocsMcpConfigSchema } from "../../../kernel/config/schema.js";

let dirs: string[] = [];
function workspace(files: Record<string, string> = {}): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "mcp-migrate-")));
  dirs.push(dir);
  for (const [rel, content] of Object.entries(files)) writeFileSync(join(dir, rel), content);
  return dir;
}
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf-8"));
const { version: _version, ...legacyPreset } = presetConfig();

describe("runMigration", () => {
  it("plans without writing, then applies with execute, then has nothing left to do", () => {
    const dir = workspace({ "docs-mcp.config.json": JSON.stringify({ roots: { source: "src", wiki: "w" } }) });
    const dry = runMigration(dir);
    expect(dry.steps[0].changes.map(c => c.path)).toEqual(["docs-mcp.config.json"]);
    expect(readJson(join(dir, "docs-mcp.config.json")).version).toBeUndefined();

    runMigration(dir, { execute: true });
    const migrated = readJson(join(dir, "docs-mcp.config.json"));
    expect(migrated.version).toBe(1);
    expect(migrated.roots).toEqual({ source: "src", wiki: "w" });
    expect(() => DocsMcpConfigSchema.parse(migrated)).not.toThrow();

    const again = runMigration(dir, { execute: true });
    expect(again.steps.flatMap(s => s.changes)).toEqual([]);
    expect(formatMigrationReport(again)).toMatch(/up to date/);
  });

  it("lets each step see the changes the steps before it planned", () => {
    const dir = workspace();
    const seen: Array<string | null> = [];
    const steps: MigrationStep[] = [
      { id: "a", title: "A", run: files => files.write("x.md", "planned", "made x") },
      { id: "b", title: "B", run: files => void seen.push(files.read("x.md")) },
    ];
    runMigration(dir, { steps });
    expect(seen).toEqual(["planned"]);
    expect(existsSync(join(dir, "x.md"))).toBe(false);
  });

  it("collects questions, reads recorded answers by step and key, and reports both", () => {
    const dir = workspace();
    const step: MigrationStep = {
      id: "ask",
      title: "Ask",
      run(files, ctx) {
        const a = ctx.answer("ADR-X-0001");
        if (a === undefined) ctx.ask("ADR-X-0001", "Which reason?");
        else files.write("answer.txt", a, "recorded the answer");
      },
    };
    const open = runMigration(dir, { steps: [step] });
    expect(open.steps[0].questions).toEqual([{ step: "ask", key: "ADR-X-0001", question: "Which reason?" }]);
    expect(formatMigrationReport(open)).toMatch(/1 question\(s\) need a human decision/);

    runMigration(dir, { steps: [step], execute: true, answers: { ask: { "ADR-X-0001": "because" } } });
    expect(readFileSync(join(dir, "answer.txt"), "utf-8")).toBe("because");
  });
});

describe("MigrationFiles", () => {
  it("lists disk and planned files together, and a move or delete hides the old path", () => {
    const dir = workspace({ "a.md": "A", "b.md": "B" });
    const files = new MigrationFiles(dir);
    files.move("a.md", "sub/a.md", "moved");
    files.remove("b.md", "removed");
    files.write("c.md", "C", "added");
    expect(files.list()).toEqual(["c.md", "sub/a.md"]);
    files.flush();
    expect(readFileSync(join(dir, "sub/a.md"), "utf-8")).toBe("A");
    expect(existsSync(join(dir, "a.md"))).toBe(false);
    expect(existsSync(join(dir, "b.md"))).toBe(false);
  });

  it("records no change for a write that leaves the content as it is", () => {
    const dir = workspace({ "a.md": "A" });
    const files = new MigrationFiles(dir);
    files.write("a.md", "A", "same");
    expect(files.changes).toEqual([]);
  });
});

describe("explicit-config", () => {
  it("reproduces what the unversioned engine ran on when the file is missing or empty", () => {
    expect(explicitLegacyConfig(undefined)).toEqual(presetConfig());
    expect(explicitLegacyConfig({})).toEqual(presetConfig());
    expect(explicitLegacyConfig(legacyPreset)).toEqual(presetConfig());
  });

  it("merges blocks per field, replaces templates and penalties whole, and fills field defaults", () => {
    const dropped: string[] = [];
    const config = explicitLegacyConfig(
      {
        documents: { types: ["adr"] },
        search: { minScore: 0.3, statusPenalties: { gone: 0.5 }, fields: [{ field: "title" }], typo: 1 },
        templates: { memo: { required: ["Position"] } },
        extra: true,
      },
      dropped,
    );
    expect(config.documents).toEqual({ types: ["adr"], validStatuses: presetConfig().documents.validStatuses });
    const search = config.search as Record<string, unknown>;
    expect(search.minScore).toBe(0.3);
    expect(search.statusPenalties).toEqual({ gone: 0.5 });
    expect(search.fields).toEqual([{ field: "title", tokenize: "forward", resolution: 5 }]);
    expect(config.templates).toEqual({
      memo: { required: ["Position"], optional: [], aliases: {}, flagUnknown: false, noQuestionsIn: [] },
    });
    expect(dropped).toEqual(["extra", "search.typo"]);
    expect(() => DocsMcpConfigSchema.parse(config)).not.toThrow();
  });

  it("leaves a versioned configuration alone", () => {
    const dir = workspace({ "docs-mcp.config.json": JSON.stringify({ version: 1 }) });
    expect(runMigration(dir).steps[0].changes).toEqual([]);
  });
});
