import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { presetConfig } from "@push-based/reasonry-test-utils";
import { MigrationFiles } from "../files.js";
import { MIGRATION_STEPS, formatMigrationReport, runMigration, type MigrationStep } from "../run.js";
import { okfConcepts } from "../steps/okf-concepts.js";
import { explicitLegacyConfig } from "../steps/explicit-config.js";
import { typeBlocksFrom } from "../steps/type-blocks.js";
import { changelogs } from "../steps/changelogs.js";
import { untypedFiles } from "../steps/untyped-files.js";
import { bareIdLinks } from "../steps/bare-id-links.js";
import { agentsMd } from "../steps/agents-md.js";
import { presetDir } from "../../../kernel/config/preset.js";
import { CONFIG_SCHEMA_URL } from "../../../kernel/config/json-schema.js";
import { ReasonryConfigSchema, type TypeBlock } from "../../../kernel/config/schema.js";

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
/** The steps up to one, for a test of the workspace as that step leaves it. */
const until = (id: string) => MIGRATION_STEPS.slice(0, MIGRATION_STEPS.findIndex(s => s.id === id) + 1);
const LEGACY_CONFIG = join(
  import.meta.dirname,
  "../../../../../..",
  "evals/fixtures/legacy-workspace/docs-mcp.config.json",
);

describe("runMigration", () => {
  it("plans without writing, then applies with execute, then has nothing left to do", () => {
    const dir = workspace({ "reasonry.config.json": JSON.stringify({ roots: { source: "src", wiki: "w" } }) });
    const dry = runMigration(dir);
    expect(dry.steps[1].changes.map(c => c.path)).toEqual(["reasonry.config.json"]);
    expect(readJson(join(dir, "reasonry.config.json")).version).toBeUndefined();

    expect(formatMigrationReport(dry)).not.toMatch(/git-blame-ignore-revs/);
    expect(formatMigrationReport(runMigration(dir, { execute: true }))).toMatch(/git-blame-ignore-revs/);
    const migrated = readJson(join(dir, "reasonry.config.json"));
    expect(migrated.version).toBe(3);
    expect(migrated.wiki).toBeUndefined();
    expect(migrated.roots).toEqual({ source: "src", wiki: "w" });
    expect(() => ReasonryConfigSchema.parse(migrated)).not.toThrow();

    const again = runMigration(dir, { execute: true });
    expect(again.steps.flatMap(s => s.changes)).toEqual([]);
    expect(formatMigrationReport(again)).toMatch(/up to date/);
  });

  it.each(["docs-mcp.config.json", "wikiphant.config.json"])(
    "renames %s, the configuration of an earlier engine, before any other step reads it",
    name => {
      const dir = workspace({ [name]: JSON.stringify({ roots: { source: "src", wiki: "w" } }) });
      const report = runMigration(dir, { execute: true });
      expect(report.steps[0].changes).toMatchObject([{ action: "move", to: "reasonry.config.json" }]);
      expect(existsSync(join(dir, name))).toBe(false);
      expect(readJson(join(dir, "reasonry.config.json")).roots).toEqual({ source: "src", wiki: "w" });
      expect(runMigration(dir).steps.flatMap(s => s.changes)).toEqual([]);
    },
  );

  it("points the $schema of a Wikiphant configuration at the Reasonry package", () => {
    const earlier = "https://unpkg.com/@push-based/wikiphant-core@1/schema/wikiphant.config.schema.json";
    const dir = workspace({ "wikiphant.config.json": JSON.stringify({ $schema: earlier, version: 3 }) });
    runMigration(dir, { execute: true, steps: until("config-file-name") });
    expect(readJson(join(dir, "reasonry.config.json")).$schema).toBe(CONFIG_SCHEMA_URL);
    expect(runMigration(dir, { steps: until("config-file-name") }).steps.flatMap(s => s.changes)).toEqual([]);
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
    const legacy = readJson(LEGACY_CONFIG);
    expect(explicitLegacyConfig(undefined)).toEqual(explicitLegacyConfig(legacy));
    expect(explicitLegacyConfig({})).toEqual(explicitLegacyConfig(legacy));
    // Followed by every later step, the legacy workspace's configuration is the preset's, except
    // that a question keeps the nine required sections the unversioned engine checked.
    const dir = workspace({ "reasonry.config.json": JSON.stringify(legacy) });
    runMigration(dir, { execute: true });
    const migrated = readJson(join(dir, "reasonry.config.json"));
    const template = migrated.types.question.template;
    expect(template.required).toHaveLength(9);
    const preset = presetConfig().types.question.template!;
    expect([...template.required, ...template.optional].sort()).toEqual(
      [...preset.required, ...preset.optional].sort(),
    );
    Object.assign(template, { required: preset.required, optional: preset.optional });
    expect(migrated).toEqual(presetConfig());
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
    expect(config.documents).toEqual({
      types: ["adr"],
      validStatuses: readJson(LEGACY_CONFIG).documents.validStatuses,
    });
    const search = config.search as Record<string, unknown>;
    expect(search.minScore).toBe(0.3);
    expect(search.statusPenalties).toEqual({ gone: 0.5 });
    expect(search.fields).toEqual([{ field: "title", tokenize: "forward", resolution: 5 }]);
    expect(config.templates).toEqual({
      memo: { required: ["Position"], optional: [], aliases: {}, flagUnknown: false, noQuestionsIn: [] },
    });
    expect(dropped).toEqual(["extra", "search.typo"]);
  });

  it("leaves a versioned configuration alone", () => {
    const dir = workspace({ "reasonry.config.json": JSON.stringify({ version: 1 }) });
    expect(runMigration(dir).steps[0].changes).toEqual([]);
  });
});

describe("type-blocks", () => {
  it("gives each type the statuses it was checked against and turns penalties into liveness", () => {
    const notes: string[] = [];
    const config = typeBlocksFrom(
      explicitLegacyConfig({
        documents: { types: ["adr", "memo"], validStatuses: ["draft", "accepted", "archived"] },
        search: { statusPenalties: { archived: 0.2, accepted: 1 } },
        templates: { adr: { required: ["Context"] } },
      }),
      notes,
    );
    const types = config.types as Record<string, Record<string, unknown>>;
    expect(Object.keys(types)).toEqual(["adr", "memo", "rfc", "evidence", "report"]);
    expect(types.adr.statuses).toEqual([
      { name: "draft", live: true },
      { name: "accepted", live: true },
      { name: "archived", live: false },
    ]);
    expect((types.adr.template as Record<string, unknown>).required).toEqual(["Context"]);
    expect(types.report.statuses).toEqual([
      { name: "open", live: true },
      { name: "resolved", live: true },
      { name: "rejected", live: true },
    ]);
    expect(types.memo).toMatchObject({ label: "memo", id: { start: "MEMO", form: "numbered" }, folder: "memo" });
    expect((config.search as Record<string, unknown>).retiredPenalty).toBe(0.2);
    expect(notes).toEqual([
      "added the rfc type, which the engine requires",
      "added the evidence type, which the engine requires",
      "added the report type, which the engine requires",
      'gave the custom type memo the folder "memo"; check its label and ID rule',
    ]);
    // The wiki block and the status sets arrive in later steps: the full run below satisfies the schema.
  });

  it("runs after explicit-config in one pass and leaves type blocks alone", () => {
    const dir = workspace({ "reasonry.config.json": "{}" });
    runMigration(dir, { execute: true });
    expect(() => ReasonryConfigSchema.parse(readJson(join(dir, "reasonry.config.json")))).not.toThrow();
    expect(runMigration(dir).steps.flatMap(s => s.changes)).toEqual([]);
  });
});

describe("initiative-prefix", () => {
  const legacyWorkspace = (files: Record<string, string>) => {
    const dir = workspace({ "reasonry.config.json": "{}" });
    for (const [rel, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), content);
    }
    return dir;
  };
  const SRC = "source/initiatives";
  const charter = (extra = "") => `---\ndoc_type: charter\nid: CHARTER\n${extra}title: "C"\n---\n\n# C\n`;

  it("moves adr_prefix to prefix, drops keys the engine ignored, and clears the charter line", () => {
    const dir = legacyWorkspace({
      [`${SRC}/a/initiative.json`]: JSON.stringify({
        name: "A",
        adr_prefix: "ADR-AA",
        tags: ["t"],
        agent: { root: "x" },
      }),
      [`${SRC}/a/context/charter.md`]: charter('adr_prefix: "ADR-AA"\n'),
    });
    const report = runMigration(dir, { execute: true });
    expect(readJson(join(dir, SRC, "a/initiative.json"))).toEqual({
      name: "A",
      prefix: "AA",
      tags: ["t"],
      recommends: [],
    });
    expect(readFileSync(join(dir, SRC, "a/context/charter.md"), "utf-8")).toBe(charter());
    expect(report.steps.find(s => s.id === "initiative-prefix")!.changes[0].summary).toMatch(/dropped keys .*: agent/);
    expect(runMigration(dir).steps.flatMap(s => s.changes)).toEqual([]);
  });

  it("creates the manifest a charter's adr_prefix stood in for", () => {
    const dir = legacyWorkspace({ [`${SRC}/b/context/charter.md`]: charter("adr_prefix: ADR-BB\n") });
    runMigration(dir, { execute: true });
    expect(readJson(join(dir, SRC, "b/initiative.json"))).toEqual({ prefix: "BB", tags: [], recommends: [] });
  });

  it("asks about a folder with no prefix anywhere, and follows the answer", () => {
    const files = { [`${SRC}/c/decisions/x.md`]: "# x\n" };
    const open = runMigration(legacyWorkspace(files));
    expect(open.steps.find(s => s.id === "initiative-prefix")!.questions.map(q => q.key)).toEqual(["c"]);

    const none = legacyWorkspace(files);
    runMigration(none, { execute: true, answers: { "initiative-prefix": { c: "none" } } });
    expect(existsSync(join(none, SRC, "c/initiative.json"))).toBe(false);

    const kept = legacyWorkspace(files);
    runMigration(kept, { execute: true, answers: { "initiative-prefix": { c: "CC" } } });
    expect(readJson(join(kept, SRC, "c/initiative.json")).prefix).toBe("CC");
  });

  it("asks about a legacy prefix that cannot be a prefix, such as a bare ADR", () => {
    const dir = legacyWorkspace({ [`${SRC}/d/initiative.json`]: JSON.stringify({ adr_prefix: "ADR", tags: [] }) });
    const report = runMigration(dir);
    expect(report.steps.find(s => s.id === "initiative-prefix")!.questions[0].key).toBe("d");
  });
});

describe("flat-decisions", () => {
  const SRC = "source/initiatives/a";
  const adr = (id: string, body = "") => `---\ndoc_type: adr\nid: ${id}\n---\n\n${body}\n`;
  function legacy(files: Record<string, string>): string {
    const dir = workspace({ "reasonry.config.json": "{}" });
    for (const [rel, content] of Object.entries({ [`${SRC}/initiative.json`]: '{"prefix":"AA"}', ...files })) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), content);
    }
    return dir;
  }

  it("moves documents out of status folders, raw ones included", () => {
    const dir = legacy({
      [`${SRC}/decisions/accepted/ADR-AA-0001-a.md`]: adr("ADR-AA-0001"),
      [`${SRC}/evidence/raw/capture.md`]: "raw\n",
    });
    runMigration(dir, { execute: true });
    expect(existsSync(join(dir, SRC, "decisions/DEC-AA-0001-a.md"))).toBe(true);
    expect(existsSync(join(dir, SRC, "decisions/accepted"))).toBe(false);
    expect(existsSync(join(dir, SRC, "evidence/capture.md"))).toBe(true);
    expect(runMigration(dir).steps.flatMap(s => s.changes)).toEqual([]);
  });

  it("turns a link labelled with the moved ID into the bare ID and re-points every other link", () => {
    const dir = legacy({
      [`${SRC}/decisions/accepted/ADR-AA-0001-a.md`]: adr(
        "ADR-AA-0001",
        "See [EVID](../../evidence/EVID-AA-0001-e.md) and [b](../draft/ADR-AA-0002-b.md#why).",
      ),
      [`${SRC}/decisions/draft/ADR-AA-0002-b.md`]: adr("ADR-AA-0002"),
      [`${SRC}/evidence/EVID-AA-0001-e.md`]: adr(
        "EVID-AA-0001",
        "Cited by [ADR-AA-0001](../decisions/accepted/ADR-AA-0001-a.md) and [the old plan](../decisions/draft/ADR-AA-0002-b.md).",
      ),
    });
    runMigration(dir, { execute: true });
    expect(readFileSync(join(dir, SRC, "decisions/DEC-AA-0001-a.md"), "utf-8")).toContain(
      "See [EVID](../evidence/EVID-AA-0001-e.md) and [b](DEC-AA-0002-b.md#why).",
    );
    expect(readFileSync(join(dir, SRC, "evidence/EVID-AA-0001-e.md"), "utf-8")).toContain(
      "Cited by DEC-AA-0001 and [the old plan](../decisions/DEC-AA-0002-b.md).",
    );
  });

  it("asks instead of overwriting when two status folders hold the same file name", () => {
    const dir = legacy({
      [`${SRC}/decisions/accepted/ADR-AA-0001-a.md`]: adr("ADR-AA-0001"),
      [`${SRC}/decisions/draft/ADR-AA-0001-a.md`]: adr("ADR-AA-0001"),
    });
    const step = runMigration(dir).steps.find(s => s.id === "flat-decisions")!;
    expect(step.questions.map(q => q.key)).toEqual([`${SRC}/decisions/draft/ADR-AA-0001-a.md`]);
  });
});

describe("status-sets", () => {
  const SRC = "source/initiatives/a";
  function legacy(files: Record<string, string>): string {
    const dir = workspace({ "reasonry.config.json": "{}" });
    for (const [rel, content] of Object.entries({ [`${SRC}/initiative.json`]: '{"prefix":"AA"}', ...files })) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), content);
    }
    return dir;
  }
  const doc = (type: string, id: string, status: string, extra = "") =>
    `---\ndoc_type: ${type}\nid: ${id}\nstatus: ${status}\ndate: 2026-05-01\n${extra}---\n\n# ${id}\n`;
  const statusOf = (dir: string, rel: string) => /^status: (\S+)$/m.exec(readFileSync(join(dir, rel), "utf-8"))?.[1];

  it("renames statuses per type and narrows the configuration", () => {
    const dir = legacy({
      [`${SRC}/decisions/ADR-AA-0001.md`]: doc("adr", "ADR-AA-0001", "proposed"),
      [`${SRC}/proposals/RFC-AA-0001.md`]: doc("rfc", "RFC-AA-0001", "draft"),
      [`${SRC}/evidence/EVID-AA-0001.md`]: doc("evidence", "EVID-AA-0001", "documented"),
    });
    runMigration(dir, { execute: true });
    expect(statusOf(dir, `${SRC}/decisions/DEC-AA-0001.md`)).toBe("draft");
    expect(statusOf(dir, `${SRC}/questions/Q-AA-0001.md`)).toBe("open");
    expect(statusOf(dir, `${SRC}/evidence/EVID-AA-0001.md`)).toBe("active");
    expect(
      readJson(join(dir, "reasonry.config.json")).types.decision.statuses.map((s: { name: string }) => s.name),
    ).toEqual(["draft", "accepted", "rejected", "superseded"]);
    expect(runMigration(dir).steps.flatMap(s => s.changes)).toEqual([]);
  });

  it("asks before accepting a blocked ADR and asks for the reason behind a successorless archive", () => {
    const files = {
      [`${SRC}/decisions/ADR-AA-0001.md`]: doc("adr", "ADR-AA-0001", "blocked"),
      [`${SRC}/decisions/ADR-AA-0002.md`]: doc("adr", "ADR-AA-0002", "archived"),
      [`${SRC}/decisions/ADR-AA-0003.md`]: doc("adr", "ADR-AA-0003", "archived", 'succeeded_by: ["ADR-AA-0004"]\n'),
    };
    const open = runMigration(legacy(files)).steps.find(s => s.id === "status-sets")!;
    expect(open.questions.map(q => q.key)).toEqual(["ADR-AA-0001", "ADR-AA-0002"]);

    const dir = legacy(files);
    runMigration(dir, {
      execute: true,
      answers: { "status-sets": { "ADR-AA-0001": "accept", "ADR-AA-0002": "Nothing replaced it." } },
    });
    expect(statusOf(dir, `${SRC}/decisions/DEC-AA-0001.md`)).toBe("accepted");
    expect(readFileSync(join(dir, SRC, "decisions/DEC-AA-0002.md"), "utf-8")).toContain(
      "> ⚠️ **Superseded** on 2026-05-01: Nothing replaced it.",
    );
    expect(statusOf(dir, `${SRC}/decisions/DEC-AA-0003.md`)).toBe("superseded");
  });

  it("turns a rejected report into a resolved one with no-action-needed", () => {
    const dir = legacy({
      "source/reports/RPT-0001.md":
        "---\ndoc_type: report\nid: RPT-0001\nstatus: rejected\ndate: 2026-05-01\nrejection:\n  rejected_by: ops\n  rejected_date: 2026-05-02\n  reason: Not a defect\n---\n\nBody\n",
    });
    runMigration(dir, { execute: true });
    const text = readFileSync(join(dir, "source/reports/RPT-0001.md"), "utf-8");
    expect(text).toContain("status: resolved");
    expect(text).toContain(
      'resolution:\n  resolved_by: "ops"\n  resolved_date: "2026-05-02"\n  action: no-action-needed\n  note: "Not a defect"',
    );
    expect(text).not.toContain("rejection:");
  });
});

describe("workspace-files", () => {
  const SHIPPED_WIKI_README = join(
    import.meta.dirname,
    "../../../../../..",
    "evals/fixtures/legacy-workspace/wiki/README.md",
  );
  function legacy(files: Record<string, string>): string {
    const dir = workspace({ "reasonry.config.json": "{}" });
    const all = { "source/initiatives/a/initiative.json": '{"prefix":"AA"}', ...files };
    for (const [rel, content] of Object.entries(all)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), content);
    }
    return dir;
  }

  it("deletes a shipped README, adds the preset's files, and gives each initiative an AGENTS.md", () => {
    const dir = legacy({ "wiki/README.md": readFileSync(SHIPPED_WIKI_README, "utf-8") });
    runMigration(dir, { execute: true });
    expect(existsSync(join(dir, "wiki/README.md"))).toBe(false);
    expect(existsSync(join(dir, "README.md"))).toBe(true);
    expect(readJson(join(dir, "templates/initiative/initiative.json")).prefix).toBe("{{prefix}}");
    expect(readFileSync(join(dir, "source/initiatives/a/AGENTS.md"), "utf-8")).toBe("");
    expect(runMigration(dir).steps.flatMap(s => s.changes)).toEqual([]);
  });

  it("asks about a README nobody shipped, and keeps or deletes it as answered", () => {
    const files = { "source/initiatives/a/README.md": "# A, written by hand\n" };
    const open = runMigration(legacy(files)).steps.find(s => s.id === "workspace-files")!;
    expect(open.questions.map(q => q.key)).toEqual(["source/initiatives/a/README.md"]);

    const kept = legacy(files);
    runMigration(kept, { execute: true, answers: { "workspace-files": { "source/initiatives/a/README.md": "keep" } } });
    expect(existsSync(join(kept, "source/initiatives/a/README.md"))).toBe(true);

    const deleted = legacy(files);
    runMigration(deleted, {
      execute: true,
      answers: { "workspace-files": { "source/initiatives/a/README.md": "delete" } },
    });
    expect(existsSync(join(deleted, "source/initiatives/a/README.md"))).toBe(false);
  });

  it("deletes a README in the reports folder on request, and never keeps it", () => {
    const files = { "source/reports/README.md": "# Reports\n" };
    const kept = legacy(files);
    const step = runMigration(kept, {
      execute: true,
      answers: { "workspace-files": { "source/reports/README.md": "keep" } },
    }).steps.find(s => s.id === "workspace-files")!;
    expect(step.questions.map(q => q.key)).toEqual(["source/reports/README.md"]);
    expect(existsSync(join(kept, "source/reports/README.md"))).toBe(true);

    const deleted = legacy(files);
    runMigration(deleted, { execute: true, answers: { "workspace-files": { "source/reports/README.md": "delete" } } });
    expect(existsSync(join(deleted, "source/reports/README.md"))).toBe(false);
  });
});

describe("okf-pages", () => {
  it("adds the wiki types and moves a page to OKF fields, resolving each source to its file", () => {
    const dir = workspace({ "reasonry.config.json": "{}" });
    const put = (rel: string, text: string) => {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    };
    put("source/initiatives/a/initiative.json", '{"prefix":"AA"}');
    put("source/initiatives/a/decisions/ADR-AA-0001-x.md", "---\ndoc_type: adr\nid: ADR-AA-0001\n---\n");
    put("source/initiatives/a/context/charter.md", "---\ndoc_type: charter\nid: CHARTER\n---\n");
    put(
      "wiki/rules/naming.md",
      "---\ntitle: Naming\ncategory: rule\nsources: [ADR-AA-0001, a/CHARTER]\nlast_updated: 2026-02-03\nlast_operation: refresh\nagent_refs: [R-01]\n---\n\nBody\n",
    );
    runMigration(dir, { execute: true, steps: until("okf-v0-3") });

    expect(readJson(join(dir, "reasonry.config.json")).wiki.types.rule).toEqual({
      folder: "rules",
      intent: "enforce",
    });
    const page = readFileSync(join(dir, "wiki/rules/naming.md"), "utf-8");
    expect(page).toContain("type: rule");
    expect(page).toContain("id: DEC-AA-0001");
    expect(page).toContain("resource: ../../source/initiatives/a/decisions/DEC-AA-0001-x.md");
    expect(page).toContain("resource: ../../source/initiatives/a/context/charter.md");
    expect(page).toMatch(/at: '?2026-02-03T00:00:00Z'?/);
    expect(page).not.toMatch(/category|last_updated|last_operation|agent_refs/);
    expect(page.endsWith("Body\n")).toBe(true);
    expect(runMigration(dir, { steps: until("okf-v0-3") }).steps.flatMap(s => s.changes)).toEqual([]);
  });

  it("asks about a page that cites an ID no source document has", () => {
    const dir = workspace({ "reasonry.config.json": "{}" });
    mkdirSync(join(dir, "wiki/rules"), { recursive: true });
    writeFileSync(
      join(dir, "wiki/rules/x.md"),
      "---\ntitle: X\ncategory: rule\nsources: [ADR-ZZ-0009]\nlast_updated: 2026-02-03\n---\n",
    );
    const step = runMigration(dir).steps.find(s => s.id === "okf-pages")!;
    expect(step.questions.map(q => q.key)).toEqual(["wiki/rules/x.md"]);
  });

  it("writes a kept unresolved source with the ID as its resource", () => {
    const dir = workspace({ "reasonry.config.json": "{}" });
    mkdirSync(join(dir, "wiki/rules"), { recursive: true });
    writeFileSync(
      join(dir, "wiki/rules/x.md"),
      "---\ntitle: X\ncategory: rule\nsources: [ADR-ZZ-0009]\nlast_updated: 2026-02-03\n---\n",
    );
    runMigration(dir, { execute: true, answers: { "okf-pages": { "wiki/rules/x.md": "keep" } } });
    const page = readFileSync(join(dir, "wiki/rules/x.md"), "utf-8");
    expect(page).toContain("resource: ADR-ZZ-0009");
    expect(page).not.toContain("resource: ''");
  });
});

describe("okf-reserved-files", () => {
  const LEGACY_WIKI = join(import.meta.dirname, "../../../../../..", "evals/fixtures/legacy-workspace/wiki");

  it("reduces the shipped index.md to the OKF version and deletes the shipped log.md and SCHEMA.md", () => {
    const dir = workspace({ "reasonry.config.json": "{}" });
    mkdirSync(join(dir, "wiki"), { recursive: true });
    for (const name of ["index.md", "log.md", "SCHEMA.md"]) {
      writeFileSync(join(dir, "wiki", name), readFileSync(join(LEGACY_WIKI, name), "utf-8"));
    }
    runMigration(dir, { execute: true });
    expect(readFileSync(join(dir, "wiki/index.md"), "utf-8")).toBe('---\nokf_version: "0.3"\n---\n');
    expect(existsSync(join(dir, "wiki/log.md"))).toBe(false);
    expect(existsSync(join(dir, "wiki/SCHEMA.md"))).toBe(false);
    expect(runMigration(dir).steps.flatMap(s => s.changes)).toEqual([]);
  });

  it("asks about an edited index.md or log.md instead of discarding it", () => {
    const dir = workspace({ "reasonry.config.json": "{}" });
    mkdirSync(join(dir, "wiki"), { recursive: true });
    writeFileSync(join(dir, "wiki/index.md"), "# Our own index\n");
    writeFileSync(join(dir, "wiki/log.md"), "# 2026-01-01\n- did a thing\n");
    const step = runMigration(dir).steps.find(s => s.id === "okf-reserved-files")!;
    expect(step.questions.map(q => q.key)).toEqual(["wiki/index.md", "wiki/log.md"]);
  });
});

describe("okf-v0-3", () => {
  it("declares version 0.3 and rewrites only the paths that resolve from the wiki root", () => {
    const dir = workspace({ "reasonry.config.json": JSON.stringify({ roots: { source: "source", wiki: "wiki" } }) });
    const put = (rel: string, text: string) => {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    };
    put("source/a/DEC-AA-0001-x.md", "---\nid: DEC-AA-0001\n---\n");
    put("wiki/index.md", '---\nokf_version: "0.2"\ntitle: Ours\n---\n');
    const body = "\nBody with resource: ../source/a/DEC-AA-0001-x.md\n";
    put(
      "wiki/a/rules/block.md",
      `---\ntype: rule\nsources:\n  - id: DEC-AA-0001\n    resource: ../source/a/DEC-AA-0001-x.md\n  - id: DEC-AA-0009\n    resource: ../source/a/gone.md\n---\n${body}`,
    );
    // A YAML writer folds a long path onto the line after `>-`, and a Windows checkout ends lines with CRLF.
    put(
      "wiki/a/rules/folded.md",
      "---\r\ntype: rule\r\nsources:\r\n  - id: DEC-AA-0001\r\n    resource: >-\r\n      ../source/a/DEC-AA-0001-x.md\r\n---\r\n",
    );
    put(
      "wiki/overview.md",
      '---\ntype: initiative\nsources: [{ id: DEC-AA-0001, resource: "../source/a/DEC-AA-0001-x.md" }, { id: spec, resource: https://example.com/spec }]\n---\n',
    );
    const overview = readFileSync(join(dir, "wiki/overview.md"), "utf-8");

    const steps = until("okf-v0-3");
    const step = runMigration(dir, { execute: true, steps }).steps.find(s => s.id === "okf-v0-3")!;
    expect(step.changes.map(c => c.path)).toEqual(["wiki/index.md", "wiki/a/rules/block.md", "wiki/a/rules/folded.md"]);
    expect(readFileSync(join(dir, "wiki/a/rules/folded.md"), "utf-8")).toBe(
      "---\r\ntype: rule\r\nsources:\r\n  - id: DEC-AA-0001\r\n    resource: >-\r\n      ../../../source/a/DEC-AA-0001-x.md\r\n---\r\n",
    );
    expect(readFileSync(join(dir, "wiki/index.md"), "utf-8")).toBe('---\nokf_version: "0.3"\ntitle: Ours\n---\n');
    expect(readFileSync(join(dir, "wiki/a/rules/block.md"), "utf-8")).toBe(
      `---\ntype: rule\nsources:\n  - id: DEC-AA-0001\n    resource: ../../../source/a/DEC-AA-0001-x.md\n  - id: DEC-AA-0009\n    resource: ../source/a/gone.md\n---\n${body}`,
    );
    // A page in the wiki root resolves the same path either way.
    expect(readFileSync(join(dir, "wiki/overview.md"), "utf-8")).toBe(overview);
    expect(runMigration(dir, { steps }).steps.flatMap(s => s.changes)).toEqual([]);
  });
});

describe("okf-concepts", () => {
  const config = (version: number) => ({
    version,
    roots: { source: "source", wiki: "wiki" },
    ...(version === 2 && {
      wiki: {
        types: { rule: { folder: "rules", intent: "enforce" }, initiative: { file: "overview.md", intent: "orient" } },
      },
    }),
  });
  const page = (keys: string, body = "") => `---\ntitle: T\n${keys}type: rule\n---\n${body}`;
  const OLD_KEYS = "summary: >-\n  One line\n  and another.\ninitiative: a\nintent: enforce\n";
  const NEW_KEYS = "description: >-\n  One line\n  and another.\n";

  it("drops the page types, renames summary, and moves pages out of the type folders", () => {
    const dir = workspace({ "reasonry.config.json": JSON.stringify(config(2)) });
    const put = (rel: string, text: string) => {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
    };
    const sources = (up: string) => `sources:\n  - id: DEC-AA-0001\n    resource: ${up}source/a/DEC-AA-0001-x.md\n`;
    put(
      "wiki/a/rules/naming.md",
      page(OLD_KEYS + sources("../../../"), "See [how](../guides/how.md) and [a](../overview.md).\n"),
    );
    put("wiki/a/overview.md", page(OLD_KEYS, "Start with [naming](rules/naming.md).\n"));
    // Two pages that would take one name stay, and so does a folder that was no type's folder.
    put("wiki/a/rules/overview.md", page(OLD_KEYS));
    put("wiki/a/guides/how.md", page(OLD_KEYS));
    put("wiki/index.md", '---\nokf_version: "0.3"\n---\n');

    const report = runMigration(dir, { execute: true, steps: [okfConcepts] });

    expect(readJson(join(dir, "reasonry.config.json"))).toEqual(config(3));
    expect(report.steps[0].changes.filter(c => c.action === "move")).toMatchObject([
      { path: "wiki/a/rules/naming.md", to: "wiki/a/naming.md" },
    ]);
    expect(readFileSync(join(dir, "wiki/a/naming.md"), "utf-8")).toBe(
      page(NEW_KEYS + sources("../../"), "See [how](guides/how.md) and [a](overview.md).\n"),
    );
    expect(readFileSync(join(dir, "wiki/a/overview.md"), "utf-8")).toBe(
      page(NEW_KEYS, "Start with [naming](naming.md).\n"),
    );
    expect(readFileSync(join(dir, "wiki/a/rules/overview.md"), "utf-8")).toBe(page(NEW_KEYS));
    expect(readFileSync(join(dir, "wiki/a/guides/how.md"), "utf-8")).toBe(page(NEW_KEYS));
    expect(runMigration(dir, { steps: [okfConcepts] }).steps.flatMap(s => s.changes)).toEqual([]);
  });

  it("renames the keys of a page copied in later, and leaves its folder", () => {
    const dir = workspace({ "reasonry.config.json": JSON.stringify(config(3)) });
    mkdirSync(join(dir, "wiki/a/rules"), { recursive: true });
    writeFileSync(join(dir, "wiki/a/rules/late.md"), page(OLD_KEYS));
    runMigration(dir, { execute: true, steps: [okfConcepts] });
    expect(readFileSync(join(dir, "wiki/a/rules/late.md"), "utf-8")).toBe(page(NEW_KEYS));
  });
});

describe("changelogs", () => {
  it("asks about each changelog, then deletes or keeps it as answered", () => {
    const dir = workspace({ "reasonry.config.json": JSON.stringify({ roots: { source: "src" } }) });
    for (const slug of ["a", "b"]) {
      mkdirSync(join(dir, "src", slug), { recursive: true });
      writeFileSync(join(dir, "src", slug, "initiative.json"), "{}");
      writeFileSync(join(dir, "src", slug, "changelog.md"), "# Changelog\n");
    }
    const asked = runMigration(dir, { steps: [changelogs] }).steps[0];
    expect(asked.questions.map(q => q.key)).toEqual(["src/a/changelog.md", "src/b/changelog.md"]);

    const answers = { changelogs: { "src/a/changelog.md": "delete", "src/b/changelog.md": "keep" } };
    runMigration(dir, { steps: [changelogs], execute: true, answers });
    expect(existsSync(join(dir, "src/a/changelog.md"))).toBe(false);
    expect(existsSync(join(dir, "src/b/changelog.md"))).toBe(true);
    expect(runMigration(dir, { steps: [changelogs], answers }).steps[0]).toMatchObject({ changes: [], questions: [] });
  });
});

describe("untyped-files", () => {
  function ws(): string {
    const dir = workspace({ "reasonry.config.json": JSON.stringify(presetConfig()) });
    const init = join(dir, "source/initiatives/a");
    for (const sub of ["plan", "decisions"]) mkdirSync(join(init, sub), { recursive: true });
    writeFileSync(join(init, "initiative.json"), "{}");
    writeFileSync(join(init, "plan/roadmap.md"), "# Our roadmap\n\nSteps.\n");
    writeFileSync(join(init, "decisions/notes.md"), "Loose notes.\n");
    writeFileSync(join(init, "plan/PLAN-X.md"), "---\nid: PLAN-X\n---\n");
    return dir;
  }

  it("asks about each Markdown file without frontmatter in a type folder", () => {
    const step = runMigration(ws(), { steps: [untypedFiles] }).steps[0];
    expect(step.questions.map(q => [q.key, q.question.includes("YYYY-MM-DD")])).toEqual([
      ["source/initiatives/a/decisions/notes.md", false],
      ["source/initiatives/a/plan/roadmap.md", true],
    ]);
  });

  it("adds the named type's frontmatter for a date and moves the file out for move", () => {
    const dir = ws();
    const answers = {
      "untyped-files": {
        "source/initiatives/a/plan/roadmap.md": "2026-11-03",
        "source/initiatives/a/decisions/notes.md": "move",
      },
    };
    runMigration(dir, { steps: [untypedFiles], execute: true, answers });
    expect(readFileSync(join(dir, "source/initiatives/a/plan/roadmap.md"), "utf-8")).toBe(
      '---\ndoc_type: plan\nid: PLAN-ROADMAP\ntitle: "Our roadmap"\nstatus: active\ninitiative: "a"\ndate: 2026-11-03\nlinks: []\n---\n\n# Our roadmap\n\nSteps.\n',
    );
    expect(existsSync(join(dir, "source/initiatives/a/notes.md"))).toBe(true);
    expect(runMigration(dir, { steps: [untypedFiles], answers }).steps[0]).toMatchObject({
      changes: [],
      questions: [],
    });
  });
});

describe("bare-id-links", () => {
  it("writes a body link to a document as its bare ID and leaves every other link alone", () => {
    const dir = workspace({ "reasonry.config.json": JSON.stringify({ roots: { source: "src" } }) });
    mkdirSync(join(dir, "src/a/decisions"), { recursive: true });
    const doc = [
      "---",
      "id: ADR-A-0002",
      "note: see [ADR-A-0001](./ADR-A-0001-x.md)",
      "---",
      "",
      "Follows [ADR-A-0001](./ADR-A-0001-x.md) and [EVID-A-0003](../evidence/EVID-A-0003-y.md).",
      "Keeps [the decision](./ADR-A-0001-x.md), [ADR-A-0001](./ADR-A-0001-x.md#context),",
      "[ADR-A-0001](./other.md), [ADR-A-0001](https://example.com/ADR-A-0001.md),",
      "and `[ADR-A-0001](./ADR-A-0001-x.md)`.",
      "",
      "```",
      "[ADR-A-0001](./ADR-A-0001-x.md)",
      "```",
      "",
    ].join("\n");
    writeFileSync(join(dir, "src/a/decisions/ADR-A-0002-z.md"), doc);

    runMigration(dir, { steps: [bareIdLinks], execute: true });
    expect(readFileSync(join(dir, "src/a/decisions/ADR-A-0002-z.md"), "utf-8")).toBe(
      doc.replace(
        "Follows [ADR-A-0001](./ADR-A-0001-x.md) and [EVID-A-0003](../evidence/EVID-A-0003-y.md).",
        "Follows ADR-A-0001 and EVID-A-0003.",
      ),
    );
    expect(runMigration(dir, { steps: [bareIdLinks] }).steps[0].changes).toEqual([]);
  });
});

describe("agents-md", () => {
  const preset = () => readFileSync(join(presetDir(), "AGENTS.md"), "utf-8");
  const LEGACY_AGENTS = join(import.meta.dirname, "../../../../../..", "evals/fixtures/legacy-workspace/AGENTS.md");

  it("replaces a shipped AGENTS.md with the preset's", () => {
    const dir = workspace({ "AGENTS.md": readFileSync(LEGACY_AGENTS, "utf-8") });
    runMigration(dir, { steps: [agentsMd], execute: true });
    expect(readFileSync(join(dir, "AGENTS.md"), "utf-8")).toBe(preset());
    expect(runMigration(dir, { steps: [agentsMd] }).steps[0].changes).toEqual([]);
  });

  it("asks about an edited AGENTS.md, then replaces or keeps it as answered", () => {
    const dir = workspace({ "AGENTS.md": "# Our rules\n" });
    expect(runMigration(dir, { steps: [agentsMd] }).steps[0].questions.map(q => q.key)).toEqual(["AGENTS.md"]);
    runMigration(dir, { steps: [agentsMd], execute: true, answers: { "agents-md": { "AGENTS.md": "keep" } } });
    expect(readFileSync(join(dir, "AGENTS.md"), "utf-8")).toBe("# Our rules\n");
    runMigration(dir, { steps: [agentsMd], execute: true, answers: { "agents-md": { "AGENTS.md": "replace" } } });
    expect(readFileSync(join(dir, "AGENTS.md"), "utf-8")).toBe(preset());
  });
});

describe("plain-type-names", () => {
  const SRC = "source/initiatives/a";
  const MANIFEST = { name: "A", prefix: "AA", domain: "Testing.", tags: [], recommends: ["ADR-AA-0001"] };
  /** The preset as docs-mcp 3 shipped it: the earlier type names, labels, ID starts, and folder. */
  function version1(change: (types: Record<string, TypeBlock>) => void = () => {}): string {
    const { decision, question, ...rest } = presetConfig().types;
    const types: Record<string, TypeBlock> = {
      adr: { ...decision, label: "ADR", id: { ...decision.id, start: "ADR" } },
      rfc: { ...question, label: "RFC", id: { ...question.id, start: "RFC" }, folder: "proposals" },
      ...rest,
    };
    change(types);
    return JSON.stringify({ ...presetConfig(), version: 1, types });
  }
  function earlier(config: string, files: Record<string, string>): string {
    const dir = workspace({ "reasonry.config.json": config });
    for (const [rel, content] of Object.entries({ [`${SRC}/initiative.json`]: JSON.stringify(MANIFEST), ...files })) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), content);
    }
    return dir;
  }
  const doc = (type: string, id: string, status: string, body = "") =>
    `---\ndoc_type: ${type}\nid: ${id}\nstatus: ${status}\ndate: 2026-05-01\n---\n\n# ${id}\n\n${body}\n`;
  const read = (dir: string, rel: string) => readFileSync(join(dir, rel), "utf-8");

  it("renames the types, the IDs, the files, and the folder, and lists the renamed IDs", () => {
    const dir = earlier(version1(), {
      [`${SRC}/decisions/ADR-AA-0001-a.md`]: doc(
        "adr",
        "ADR-AA-0001",
        "accepted",
        "Settles [the question](../proposals/RFC-AA-0001-q.md). See RFC-AA-0001 and RFC-2119.",
      ),
      [`${SRC}/proposals/RFC-AA-0001-q.md`]: doc("rfc", "RFC-AA-0001", "open"),
      "wiki/rules/r.md":
        "---\ntype: rule\nsources:\n  - id: RFC-AA-0001\n    resource: ../../source/initiatives/a/proposals/RFC-AA-0001-q.md\n---\n\n_Source: RFC-AA-0001 §Summary (rfc, open)_\n",
    });
    runMigration(dir, { execute: true });

    expect(readJson(join(dir, "reasonry.config.json"))).toEqual(presetConfig());
    const decision = read(dir, `${SRC}/decisions/DEC-AA-0001-a.md`);
    expect(decision).toContain("doc_type: decision\nid: DEC-AA-0001\n");
    expect(decision).toContain("Settles [the question](../questions/Q-AA-0001-q.md). See Q-AA-0001 and RFC-2119.");
    expect(read(dir, `${SRC}/questions/Q-AA-0001-q.md`)).toContain("doc_type: question\nid: Q-AA-0001\n");
    expect(existsSync(join(dir, SRC, "proposals"))).toBe(false);
    expect(readJson(join(dir, SRC, "initiative.json")).recommends).toEqual(["DEC-AA-0001"]);
    const page = read(dir, "wiki/rules/r.md");
    expect(page).toContain("resource: ../../source/initiatives/a/questions/Q-AA-0001-q.md");
    expect(page).toContain("_Source: Q-AA-0001 §Summary (question, open)_");
    const renames = read(dir, "id-renames.md");
    expect(renames).toContain(`| ADR-AA-0001 | DEC-AA-0001 | ${SRC}/decisions/DEC-AA-0001-a.md |`);
    expect(renames).toContain(`| RFC-AA-0001 | Q-AA-0001 | ${SRC}/questions/Q-AA-0001-q.md |`);

    expect(runMigration(dir).steps.flatMap(s => s.changes)).toEqual([]);
  });

  it("keeps an ID start and a folder the workspace set itself", () => {
    const config = version1(types => {
      types.adr.id.start = "DR";
      types.rfc.folder = "rfcs";
    });
    const dir = earlier(config, {
      [`${SRC}/decisions/DR-AA-0001.md`]: doc("adr", "DR-AA-0001", "accepted", "See RFC-AA-0001."),
      [`${SRC}/rfcs/RFC-AA-0001.md`]: doc("rfc", "RFC-AA-0001", "open"),
    });
    runMigration(dir, { execute: true });

    const types = readJson(join(dir, "reasonry.config.json")).types;
    expect([types.decision.id.start, types.question.id.start, types.question.folder]).toEqual(["DR", "Q", "rfcs"]);
    expect(read(dir, `${SRC}/decisions/DR-AA-0001.md`)).toContain("doc_type: decision\nid: DR-AA-0001\n");
    expect(read(dir, `${SRC}/decisions/DR-AA-0001.md`)).toContain("See Q-AA-0001.");
    expect(read(dir, `${SRC}/rfcs/Q-AA-0001.md`)).toContain("doc_type: question\nid: Q-AA-0001\n");
  });

  it("asks when the workspace already has a type with the new name", () => {
    const dir = earlier(
      version1(types => {
        types.decision = types.adr;
      }),
      {},
    );
    const step = runMigration(dir, { execute: true }).steps.find(s => s.id === "plain-type-names")!;
    expect(step.questions.map(q => q.key)).toEqual(["reasonry.config.json"]);
    expect(readJson(join(dir, "reasonry.config.json")).version).toBe(1);
  });
});
