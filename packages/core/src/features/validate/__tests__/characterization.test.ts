/**
 * Characterization tests for the `validate` feature.
 *
 * These pin behaviour that EXISTS TODAY rather than behaviour anyone designed. The
 * engine is scheduled for a round of third-party library swaps — tinyglobby for the
 * hand-rolled fs walkers, remark/mdast for the markdown readers, the `yaml` package
 * for the frontmatter splicer, graphology for the graph loaders — and each of those
 * quietly changes an edge the current code has: which filenames a walk skips, how a
 * link target is decoded, whether a `.MD` suffix counts, what a graph-loaded document
 * knows about itself. Every assertion below is therefore on a CONCRETE value: the
 * issue `type` string, the severity, the exact message, the exact count, the exact
 * relative path. Those strings are the contract the downstream skills read.
 *
 * What is deliberately NOT here: the frontmatter Zod rules. frontmatter-schemas.test.ts
 * covers those exhaustively, validator-core.test.ts covers the source/wiki core wiring,
 * validator.test.ts covers extractBodyLinks and the graph-version guard, and
 * validate-initiative.test.ts covers the manifest happy paths. This file fills the gaps
 * around them: the walk boundaries, the resolution edges, the error paths, and the
 * places where the four cores disagree with each other.
 *
 * Findings marked `// SUSPECTED BUG:` characterize the current (wrong-looking) output
 * on purpose — per house convention, they are pinned, not fixed.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { validateSourceCore } from "../source.js";
import { validateWikiCore } from "../wiki.js";
import { validateXrefsCore } from "../xrefs.js";
import { validateInitiativeCore } from "../initiative.js";
import { validate } from "../run.js";
import { GRAPH_SCHEMA_VERSION } from "../../graph/version.js";
import { INITIATIVE_CONFIG_FILE } from "../../../kernel/config/layout.js";
import { TempWorkspace, okfPage, presetConfig } from "@push-based/wikiphant-test-utils";
import { createEngine } from "../../../kernel/engine.js";

// ── Fixture builders ─────────────────────────────────────────────────────────

const INIT = "my-initiative";

/** A source decision that is clean under the fixture initiative unless overridden. */
function decision(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    doc_type: "decision",
    id: "DEC-PROJ-0001",
    title: "A decision",
    summary: "Summary text",
    status: "accepted",
    initiative: INIT,
    date: "2026-01-01",
    tags: ["topic/x"],
    owners: ["Team Alpha"],
    reviewers: ["Team Beta"],
    links: [],
    ...over,
  };
}

/** A wiki rule page that is clean under the fixture initiative unless overridden. */
function wikiPage(over: Record<string, unknown> = {}): Record<string, unknown> {
  return okfPage({
    title: "A Rule Page",
    summary: "Summary of the rule",
    initiative: INIT,
    category: "rule",
    intent: "enforce",
    sources: ["DEC-PROJ-0001"],
    last_updated: "2026-01-01",
    last_operation: "generate",
    ...over,
  });
}

function freshWorkspace(): TempWorkspace {
  const ws = new TempWorkspace();
  ws.addInitiative(INIT, { prefix: "PROJ", tags: ["topic/x", "kind/decision"], recommends: [] });
  return ws;
}

/** Workspace-relative path of a source document, as `relativePath` renders it. */
function srcRel(...parts: string[]): string {
  return join("source", "initiatives", ...parts);
}

// ── 1. Which files the source walk actually reaches ──────────────────────────
// getSourceDirs + collectFiles decide the corpus: every Markdown file in a type folder is
// a document. A glob library swap re-decides both, so pin the boundary.

describe("validateSourceCore — corpus walk boundaries", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
  });

  afterEach(() => ws.cleanup());

  it("scans type folders recursively, reports a nested folder, and holds every Markdown file to the schema", async () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision());
    ws.writeSource(`${INIT}/decisions/nested/deeper/DEC-PROJ-0002-b.md`, decision({ id: "DEC-PROJ-0002" }));
    ws.writeSource(
      `${INIT}/questions/Q-PROJ-0001-c.md`,
      decision({ doc_type: "question", id: "Q-PROJ-0001", status: "open" }),
    );

    // Names the engine used to skip are documents like any other.
    for (const name of ["_template-decision.md", "README.md"]) {
      ws.writeRaw(join(ws.sourceRoot, INIT, "decisions", name), "# junk, no frontmatter\n");
    }
    // Not markdown at all.
    ws.writeRaw(join(ws.sourceRoot, INIT, "decisions", "notes.txt"), "not markdown");

    const result = await validateSourceCore(ws.engine);

    expect(result.totalFiles).toBe(5);
    expect(result.totalErrors).toBe(3);
    expect(result.issues.map(i => [i.file, i.errors])).toEqual([
      [srcRel(INIT, "decisions", "README.md"), ["No YAML frontmatter found"]],
      [srcRel(INIT, "decisions", "_template-decision.md"), ["No YAML frontmatter found"]],
      [
        srcRel(INIT, "decisions", "nested", "deeper", "DEC-PROJ-0002-b.md"),
        [
          `Nested folder: documents live directly in decisions/, with the status in the frontmatter. Move the file to ${join(INIT, "decisions", "DEC-PROJ-0002-b.md")}.`,
        ],
      ],
    ]);
  });

  it("reaches context/ and plan/ like every other type folder", async () => {
    ws.writeSource(
      `${INIT}/context/CONTEXT-GLOSSARY.md`,
      decision({ doc_type: "context", id: "CONTEXT-GLOSSARY", status: "bogus-status" }),
    );
    ws.writeSource(
      `${INIT}/plan/PLAN-ROLLOUT.md`,
      decision({ doc_type: "plan", id: "PLAN-ROLLOUT", status: "bogus-status" }),
    );
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ status: "bogus-status" }));

    const result = await validateSourceCore(ws.engine);

    expect(result.totalFiles).toBe(3);
    expect(result.issues.map(i => i.id)).toEqual(["DEC-PROJ-0001", "CONTEXT-GLOSSARY", "PLAN-ROLLOUT"]);
  });

  // Raw material lives outside the type folders; evidence/raw is a nested folder like any other.
  it("reports a document under evidence/raw/ as a nested folder", async () => {
    ws.writeSource(
      `${INIT}/evidence/raw/EVID-PROJ-0001-capture.md`,
      decision({
        doc_type: "evidence",
        id: "EVID-PROJ-0001",
        tags: ["not/in/vocab"],
      }),
    );

    const result = await validateSourceCore(ws.engine);

    expect(result.totalFiles).toBe(1);
    expect(result.issues[0].errors.some(e => e.startsWith("Nested folder"))).toBe(true);
  });

  it("includes source/reports/ in the same walk as the initiative dirs", async () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision());
    ws.writeReport("RPT-0001-drift.md", {
      doc_type: "report",
      id: "RPT-0001",
      title: "A report",
      report_type: "drift",
      status: "open",
      date: "2026-01-01",
      reporter: "agent",
      initiative: INIT,
      related_sources: [],
    });

    const result = await validateSourceCore(ws.engine);

    expect(result.totalFiles).toBe(2);
    const report = result.issues.find(i => i.id === "RPT-0001");
    expect(report?.file).toBe(join("source", "reports", "RPT-0001-drift.md"));
    // Reaching the report-specific message proves the delegation ran inside the walk.
    expect(report?.errors).toContain("related_sources must contain at least one source ID");
  });
});

// ── 2. How findings are grouped onto an issue ────────────────────────────────

describe("validateSourceCore — issue grouping and id handling", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
  });

  afterEach(() => ws.cleanup());

  it("labels the issue '?' when the document declares no id", async () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-noid.md`, decision({ id: undefined }));

    const result = await validateSourceCore(ws.engine);

    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].id).toBe("?");
    expect(result.issues[0].errors).toContain("Missing required field: id");
  });

  it("appends the duplicate-id error after the file's own schema errors", async () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision());
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-b.md`, decision({ tags: ["not/in/vocab"] }));

    const result = await validateSourceCore(ws.engine);

    const b = result.issues.find(i => i.file.endsWith("DEC-PROJ-0001-b.md"))!;
    expect(b.errors).toEqual([
      'Invalid tag "not/in/vocab" for initiative "my-initiative" (allowed: topic/x, kind/decision)',
      `Duplicate id "DEC-PROJ-0001" — also declared by: ${srcRel(INIT, "decisions", "DEC-PROJ-0001-a.md")}`,
    ]);
  });

  // CHARTER and PLAN-<NAME> repeat in every initiative by design: the store and the graph
  // key them as `<initiative>/<id>`, so only a repeat inside one initiative collides.
  it("reports a repeated charter ID inside one initiative, not across initiatives", async () => {
    const charter = (initiative: string) => ({
      doc_type: "charter",
      id: "CHARTER",
      title: "Charter",
      status: "active",
      initiative,
      owners: ["Team"],
      reviewers: ["Board"],
      date: "2026-01-01",
      links: [],
    });
    ws.addInitiative("other", { prefix: "OTH", tags: [], recommends: [] });
    ws.writeSource(`${INIT}/context/charter.md`, charter(INIT));
    ws.writeSource("other/context/charter.md", charter("other"));
    const across = await validateSourceCore(ws.engine);
    expect(across.issues.flatMap(i => i.errors).filter(e => e.startsWith("Duplicate id"))).toEqual([]);

    ws.writeSource(`${INIT}/context/charter-copy.md`, charter(INIT));
    const inside = await validateSourceCore(ws.engine);
    expect(inside.issues.flatMap(i => i.errors).filter(e => e.startsWith("Duplicate id"))).toEqual([
      `Duplicate id "CHARTER" — also declared by: ${srcRel(INIT, "context", "charter.md")}`,
      `Duplicate id "CHARTER" — also declared by: ${srcRel(INIT, "context", "charter-copy.md")}`,
    ]);
  });

  // The collision map is keyed on a TRUTHY `fm.id`, so two documents that both declare
  // `id: ""` collide on disk but not in the check. They are still rejected — by the
  // schema's min-length rule — so nothing escapes; the point is that the message a
  // reader gets is "id: too small", never "Duplicate id".
  it("does not report a collision between two empty-string ids", async () => {
    ws.writeSource(`${INIT}/decisions/empty-a.md`, decision({ id: "" }));
    ws.writeSource(`${INIT}/decisions/empty-b.md`, decision({ id: "" }));

    const result = await validateSourceCore(ws.engine);

    expect(result.issues).toHaveLength(2);
    expect(result.issues.map(i => i.id)).toEqual(["?", "?"]);
    expect(result.issues.flatMap(i => i.errors).some(e => e.startsWith("Duplicate id"))).toBe(false);
    expect(result.issues.every(i => i.errors.some(e => e.startsWith("id:")))).toBe(true);
  });
});

// ── 3. The orchestrator ──────────────────────────────────────────────────────

describe("validate() orchestrator", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
  });

  afterEach(() => ws.cleanup());

  it("sums errors and warnings across all four cores", async () => {
    // 1 source error (invalid status) + 1 xref error (dangling flat link)
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0001-a.md`,
      decision({
        status: "bogus-status",
        links: ["DEC-PROJ-9999"],
      }),
    );
    ws.writeWiki(
      "rules/page.md",
      wikiPage({
        sources: [{ id: "DEC-PROJ-0001", resource: `../../${srcRel(INIT, "decisions", "DEC-PROJ-0001-a.md")}` }],
      }),
    );
    // The wiki is an OKF bundle: its index.md declares the version and lists nothing.
    ws.writeRaw(join(ws.wikiRoot, "index.md"), '---\nokf_version: "0.3"\n---\n');
    // A directory under source/initiatives/ with no manifest is NOT an initiative: it
    // does not count, and validate warns once that its documents are not scanned.
    mkdirSync(join(ws.sourceRoot, "stray"), { recursive: true });
    ws.reset();

    const result = await validate(ws.engine);

    expect(result.target).toBe("all");
    expect(result.source!.totalErrors).toBe(1);
    expect(result.source!.totalWarnings).toBe(0);
    expect(result.wiki!.totalFiles).toBe(1);
    expect(result.wiki!.totalErrors).toBe(0);
    expect(result.xrefs!.totalErrors).toBe(1);
    expect(result.xrefs!.issues.map(i => i.type)).toEqual(["broken_id"]);
    expect(result.initiative!.totalInitiatives).toBe(1);
    expect(result.initiative!.totalWarnings).toBe(1);

    expect(result.totalErrors).toBe(2);
    expect(result.totalWarnings).toBe(1);
    expect(result.valid).toBe(false);
  });

  it('validate("wiki") leaves the other three cores undefined', async () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ status: "bogus-status" }));
    ws.writeWiki("rules/page.md", wikiPage());

    const result = await validate(ws.engine, "wiki");

    expect(result.target).toBe("wiki");
    expect(result.wiki!.totalFiles).toBe(1);
    expect(result.source).toBeUndefined();
    expect(result.xrefs).toBeUndefined();
    expect(result.initiative).toBeUndefined();
    // The source error above is genuinely excluded from the aggregate.
    expect(result.totalErrors).toBe(0);
    expect(result.valid).toBe(true);
  });

  // `dirs` scopes a single core's scan and is ambiguous against target "all" (one list
  // cannot mean the source, wiki and initiative roots at once), so it is rejected there.
  it("rejects `dirs` when combined with target all", async () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision());
    const decisions = join(ws.sourceRoot, INIT, "decisions");

    await expect(validate(ws.engine, "all", { dirs: [decisions] })).rejects.toThrow(/dirs/);
  });

  // The initiative core self-selects its slugs and performs no directory scan, so a
  // `dirs` restrict against it used to be a silent no-op. It is now rejected loudly,
  // the same way target "all" is.
  it("rejects `dirs` when combined with target initiative", async () => {
    mkdirSync(join(ws.sourceRoot, "stray"), { recursive: true });
    ws.reset();

    await expect(validate(ws.engine, "initiative", { dirs: [join(ws.root, "no-such-dir")] })).rejects.toThrow(
      /target "initiative"/,
    );
  });

  // A workspace with no wiki/ directory is a legitimate state (this repo ships wiki/ empty,
  // and an initiative can exist before its wiki is bootstrapped): the wiki core finds no
  // scan dir and reports a clean pass, so validate(ws.engine, "all") is not blocked by it (OQ4).
  it("passes validate(ws.engine, 'all') cleanly when the wiki directory does not exist", async () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision());
    rmSync(ws.wikiRoot, { recursive: true, force: true });
    ws.reset();

    const result = await validate(ws.engine, "all");

    expect(result.source!.totalErrors).toBe(0);
    expect(result.wiki!.totalFiles).toBe(0);
    expect(result.wiki!.issues).toEqual([]);
    expect(result.wiki!.totalErrors).toBe(0);
    expect(result.totalErrors).toBe(0);
    expect(result.valid).toBe(true);
  });
});

// ── 4. Which files the wiki walk reaches ─────────────────────────────────────

describe("validateWikiCore — page selection", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
  });

  afterEach(() => ws.cleanup());

  it("skips the OKF reserved index.md and log.md, and validates every other page", async () => {
    ws.writeWiki("rules/a.md", wikiPage());
    for (const name of ["SCHEMA.md", "log.md", "README.md"]) {
      ws.writeRaw(join(ws.wikiRoot, name), "# junk, no frontmatter\n");
    }
    // Only index.md and log.md are reserved; these two are pages.
    ws.writeRaw(join(ws.wikiRoot, "rules", "index-of-pages.md"), "# junk, no frontmatter\n");
    ws.writeRaw(join(ws.wikiRoot, "rules", "logbook.md"), "# junk, no frontmatter\n");
    ws.writeRaw(join(ws.wikiRoot, "rules", "notes.txt"), "not markdown");

    const result = await validateWikiCore(ws.engine);

    expect(result.totalFiles).toBe(5);
    expect(result.totalErrors).toBe(4);
    expect(result.issues.map(i => i.file).sort()).toEqual([
      join("wiki", "README.md"),
      join("wiki", "SCHEMA.md"),
      join("wiki", "rules", "index-of-pages.md"),
      join("wiki", "rules", "logbook.md"),
    ]);
    expect(result.issues.every(i => i.errors[0] === "No YAML frontmatter found")).toBe(true);
    expect(result.valid).toBe(false);
  });

  it("checks the category against the IMMEDIATE parent directory only", async () => {
    // Nested one level below guides/ → the immediate parent is "deeper", so it fails.
    ws.writeWiki("guides/deeper/nested.md", wikiPage({ category: "guide", intent: "execute" }));
    // Nested ANYWHERE, as long as the immediate parent is rules/ → it passes.
    ws.writeWiki("extra/rules/page.md", wikiPage());

    const result = await validateWikiCore(ws.engine);

    expect(result.totalFiles).toBe(2);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].file).toBe(join("wiki", "guides", "deeper", "nested.md"));
    expect(result.issues[0].errors).toEqual(['Type "guide" expects directory "guides/" but file is in "deeper/"']);
  });

  it("reports totalFiles 0 and valid true for an existing but empty wiki tree", async () => {
    const result = await validateWikiCore(ws.engine);
    expect(result).toEqual({ totalFiles: 0, totalErrors: 0, totalWarnings: 0, issues: [], valid: true });
  });
});

// ── 5. The two module-level caches in wiki.ts ────────────────────────────────
// `validateWikiCore` builds the source-id set and reads index.md once per RUN and threads
// them down — they are no longer module singletons. Inside the long-lived MCP server a
// second `validate --target wiki` call therefore sees the current corpus: a page or id
// fixed after an earlier call is picked up on the next run, not frozen until restart.
describe("validateWikiCore — per-run source/index state", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
  });

  afterEach(() => ws.cleanup());

  it("re-resolves a source id added to the corpus mid-session", async () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision());
    const resource = (file: string) => `../../${srcRel(INIT, "decisions", file)}`;
    ws.writeWiki(
      "rules/page.md",
      wikiPage({
        sources: [
          { id: "DEC-PROJ-0001", resource: resource("DEC-PROJ-0001-a.md") },
          { id: "DEC-PROJ-0002", resource: resource("DEC-PROJ-0002-b.md") },
        ],
      }),
    );

    const before = await validateWikiCore(ws.engine, { checkSources: true });
    expect(before.issues.flatMap(i => i.warnings)).toEqual([
      'Source ID "DEC-PROJ-0002" not found in source/ documents',
      `Source "DEC-PROJ-0002" resource not found: ${resource("DEC-PROJ-0002-b.md")}`,
    ]);

    // The missing document now exists, and every documented cache reset has been run.
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0002-b.md`, decision({ id: "DEC-PROJ-0002" }));
    ws.reset();

    const after = await validateWikiCore(ws.engine, { checkSources: true });
    expect(after.issues.flatMap(i => i.warnings)).toEqual([]);
  });
});

// ── 6. How a frontmatter reference is classified ─────────────────────────────
// resolveRef sorts every ref into id / path / unknown, and only the first two are
// ever reported. The classification is pure string inspection, so it is exactly the
// kind of thing a "tidy this up" refactor changes without noticing.

describe("validateXrefsCore — reference classification", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
  });

  afterEach(() => ws.cleanup());

  const dir = (w: TempWorkspace) => join(w.sourceRoot, INIT, "decisions", "accepted");

  it("reports a dangling relative .md ref as a broken_path ERROR", () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ links: ["./gone.md"] }), "", {
      conform: false,
    });

    const issues = validateXrefsCore(ws.engine).issues;

    expect(issues).toEqual([
      {
        file: srcRel(INIT, "decisions", "DEC-PROJ-0001-a.md"),
        id: "DEC-PROJ-0001",
        severity: "error",
        type: "broken_path",
        message: "links references missing file: ./gone.md",
      },
    ]);
  });

  it("resolves a path ref relative to the referring document's own directory", () => {
    // The correct traversal is one level up (out of decisions/); two levels up would
    // not resolve, so this pins the base directory, not just the join.
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0001-a.md`,
      decision({
        links: ["../../questions/Q-PROJ-0001-c.md", "../questions/Q-PROJ-0001-c.md"],
      }),
      "",
      { conform: false },
    );
    ws.writeSource(`${INIT}/questions/Q-PROJ-0001-c.md`, decision({ doc_type: "question", id: "Q-PROJ-0001" }), "", {
      conform: false,
    });

    const result = validateXrefsCore(ws.engine);

    expect(result.totalDocuments).toBe(2);
    expect(result.issues.map(i => i.message)).toEqual([
      "links references missing file: ../../questions/Q-PROJ-0001-c.md",
    ]);
  });

  // A wiki-style namespaced source id contains "/", which makes resolveRef read it as
  // a relative path rather than an identifier — so it is reported as a missing FILE.
  it("classifies a slug-namespaced id as a path, not an id", () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ links: [`${INIT}/CHARTER`] }), "", {
      conform: false,
    });

    const issues = validateXrefsCore(ws.engine).issues;

    expect(issues).toHaveLength(1);
    expect(issues[0].type).toBe("broken_path");
    expect(issues[0].message).toBe("links references missing file: my-initiative/CHARTER");
  });

  // SUSPECTED BUG: a ref that is neither ID-prefixed nor path-shaped falls into
  // resolveRef's "unknown" bucket, which validateXrefsCore never inspects — the
  // computed `exists` flag was discarded. A typo'd bare word in `links` is now reported as
  // a broken reference just like the id and path cases — but a real id whose prefix the
  // pattern does not list (RPT-) still resolves via the index and stays quiet.
  it("reports a link that is neither an id nor a path", () => {
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0001-a.md`,
      decision({ links: ["seeTheCharter", "DEC-PROJ-9999"] }),
      "",
      {
        conform: false,
      },
    );

    const result = validateXrefsCore(ws.engine);

    // The sibling dangling ID in the same array IS reported, so the link loop ran and
    // reached the bare word — it was classified, then discarded.
    expect(result.totalDocuments).toBe(1);
    expect(result.issues.map(i => i.message)).toEqual([
      "links references unknown ID: seeTheCharter",
      "links references unknown ID: DEC-PROJ-9999",
    ]);
  });

  it("checks the promoted top-level fields for paths too, labelled by their own name", () => {
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0001-a.md`,
      decision({
        links: [],
        succeeded_by: ["./gone.md"],
        resolves: ["DEC-PROJ-9999"],
      }),
      "",
      { conform: false },
    );

    const issues = validateXrefsCore(ws.engine).issues;

    expect(issues.map(i => `${i.type}|${i.message}`).sort()).toEqual([
      "broken_id|resolves references unknown ID: DEC-PROJ-9999",
      "broken_path|succeeded_by references missing file: ./gone.md",
    ]);
    expect(issues.every(i => i.severity === "error")).toBe(true);
  });

  it("skips a non-string link entry rather than coercing it", () => {
    // A YAML map inside the link array reaches the xref layer intact; the shape error
    // is the frontmatter schema's to report, so nothing is emitted here.
    ws.writeRaw(
      join(dir(ws), "DEC-PROJ-0001-a.md"),
      [
        "---",
        "id: DEC-PROJ-0001",
        "doc_type: decision",
        "title: Object entry",
        "status: accepted",
        "links:",
        "  - id: DEC-PROJ-9999",
        "  - DEC-PROJ-9998",
        "---",
        "Body",
      ].join("\n"),
    );

    const result = validateXrefsCore(ws.engine);

    // The string sibling in the same array is reported, so the loop did visit the map
    // entry and chose to skip it rather than never getting there.
    expect(result.totalDocuments).toBe(1);
    expect(result.issues.map(i => i.message)).toEqual(["links references unknown ID: DEC-PROJ-9998"]);
    expect(JSON.stringify(result.issues)).not.toContain("[object Object]");
  });
});

// ── 7. Body-link resolution ──────────────────────────────────────────────────
// checkableMdPath is a hand-rolled URL/suffix reducer. remark would replace all of it.

describe("validateXrefsCore — body-link resolution", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
  });

  afterEach(() => ws.cleanup());

  function writeDoc(body: string, id = "DEC-PROJ-0001"): void {
    ws.writeSource(`${INIT}/decisions/${id}-a.md`, decision({ id }), body, { conform: false });
  }

  it("strips a query string before checking, but reports the target as authored", () => {
    // Both links reduce to "./gone.md", so they are deduplicated to ONE issue, and the
    // surviving message is the first target as written — query string included.
    writeDoc("See [one](./gone.md?v=1) and [two](./gone.md).");

    const issues = validateXrefsCore(ws.engine).issues;

    expect(issues).toHaveLength(1);
    expect(issues[0].type).toBe("broken_body_link");
    expect(issues[0].severity).toBe("warning");
    expect(issues[0].message).toBe("body link references missing file: ./gone.md?v=1");
  });

  it("percent-decodes a target before resolving it", () => {
    ws.writeRaw(join(ws.sourceRoot, INIT, "decisions", "spaced name.md"), "no frontmatter\n");
    // The control proves the body was read: without decoding, "./spaced%20name.md"
    // would be reported alongside it.
    writeDoc("See [spaced](./spaced%20name.md) and [gone](./gone.md).");

    expect(validateXrefsCore(ws.engine).issues.map(i => i.message)).toEqual([
      "body link references missing file: ./gone.md",
    ]);
  });

  it("falls back to the raw target when percent-decoding throws", () => {
    // "%zz" is not a valid escape; decodeURIComponent throws and the raw path is used,
    // which is what makes this file resolve.
    ws.writeRaw(join(ws.sourceRoot, INIT, "decisions", "bad%zz.md"), "no frontmatter\n");
    writeDoc("See [odd](./bad%zz.md) and [gone](./gone.md).");

    expect(validateXrefsCore(ws.engine).issues.map(i => i.message)).toEqual([
      "body link references missing file: ./gone.md",
    ]);
  });

  it("resolves a root-absolute target against the workspace root", () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0002-b.md`, decision({ id: "DEC-PROJ-0002" }), "", {
      conform: false,
    });
    writeDoc(
      [`Present: [b](/source/initiatives/${INIT}/decisions/DEC-PROJ-0002-b.md).`, "Absent: [x](/nowhere.md)."].join(
        "\n",
      ),
    );

    const issues = validateXrefsCore(ws.engine).issues.filter(i => i.id === "DEC-PROJ-0001");

    expect(issues).toHaveLength(1);
    expect(issues[0].message).toBe("body link references missing file: /nowhere.md");
  });

  // SUSPECTED BUG: the ".md" suffix test is case-sensitive, so an uppercase or mixed
  // case extension is dropped as "not a markdown link" and never checked. On the
  // case-insensitive filesystems this engine runs on, ./GONE.MD is the same broken link
  // as ./gone.md. The suffix comparison should be case-folded.
  it("checks a link whose .md extension is uppercase", () => {
    writeDoc("See [gone](./gone.MD), [alsogone](./gone.Md) and [lower](./gone.md).");

    // The suffix test is case-folded, so all three spellings of the missing file report.
    expect(validateXrefsCore(ws.engine).issues.map(i => i.message)).toEqual([
      "body link references missing file: ./gone.MD",
      "body link references missing file: ./gone.Md",
      "body link references missing file: ./gone.md",
    ]);
  });

  it("ignores protocol-relative targets", () => {
    writeDoc("See [cdn](//example.com/docs/gone.md) and [local](./gone.md).");

    expect(validateXrefsCore(ws.engine).issues.map(i => i.message)).toEqual([
      "body link references missing file: ./gone.md",
    ]);
  });

  it("deduplicates per document, not across the corpus", () => {
    writeDoc("Twice: [a](./gone.md) [b](./gone.md).", "DEC-PROJ-0001");
    writeDoc("Once: [c](./gone.md).", "DEC-PROJ-0002");

    const issues = validateXrefsCore(ws.engine).issues;

    expect(issues).toHaveLength(2);
    expect(issues.map(i => i.id).sort()).toEqual(["DEC-PROJ-0001", "DEC-PROJ-0002"]);
    expect(issues.every(i => i.type === "broken_body_link")).toBe(true);
  });
});

// ── 8. Stale-reference gating ────────────────────────────────────────────────

describe("validateXrefsCore — stale-reference gating", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
  });

  afterEach(() => ws.cleanup());

  function retiredTarget(over: Record<string, unknown> = {}): void {
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0002-old.md`,
      decision({
        id: "DEC-PROJ-0002",
        status: "superseded",
        ...over,
      }),
      "",
      { conform: false },
    );
  }

  it("says 'superseded by unknown' when the target names no successor", () => {
    retiredTarget();
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ links: ["DEC-PROJ-0002"] }), "", {
      conform: false,
    });

    const stale = validateXrefsCore(ws.engine).issues.filter(i => i.type === "stale_ref");

    expect(stale).toHaveLength(1);
    expect(stale[0].message).toBe("links references superseded DEC-PROJ-0002 (superseded by unknown)");
  });

  it("names each successor once, dropping duplicates and non-strings", () => {
    retiredTarget({ succeeded_by: ["DEC-PROJ-0003", "DEC-PROJ-0003", 42, "DEC-PROJ-0004"] });
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ links: ["DEC-PROJ-0002"] }), "", {
      conform: false,
    });

    const stale = validateXrefsCore(ws.engine).issues.filter(i => i.type === "stale_ref");

    expect(stale[0].message).toBe(
      "links references superseded DEC-PROJ-0002 (superseded by DEC-PROJ-0003, DEC-PROJ-0004)",
    );
  });

  it("exempts a superseded or archived referrer from the stale check", () => {
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0003-arch.md`,
      decision({ id: "DEC-PROJ-0003", status: "superseded" }),
      "",
      {
        conform: false,
      },
    );
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0004-ref.md`,
      decision({
        id: "DEC-PROJ-0004",
        status: "superseded",
        links: ["DEC-PROJ-0003"],
      }),
      "",
      { conform: false },
    );
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0005-ref.md`,
      decision({
        id: "DEC-PROJ-0005",
        status: "superseded",
        succeeded_by: ["DEC-PROJ-0004"],
        links: ["DEC-PROJ-0003"],
      }),
      "",
      { conform: false },
    );
    // Control: the identical link from an ACTIVE referrer is reported.
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0006-ref.md`,
      decision({
        id: "DEC-PROJ-0006",
        links: ["DEC-PROJ-0003"],
      }),
      "",
      { conform: false },
    );

    const stale = validateXrefsCore(ws.engine).issues.filter(i => i.type === "stale_ref");

    expect(stale.map(i => i.id)).toEqual(["DEC-PROJ-0006"]);
    expect(stale[0].message).toBe("links references superseded DEC-PROJ-0003 (superseded by unknown)");
  });

  it("exempts the promoted top-level fields — they are expected to point at retired docs", () => {
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0003-arch.md`,
      decision({ id: "DEC-PROJ-0003", status: "superseded" }),
      "",
      {
        conform: false,
      },
    );
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0001-a.md`,
      decision({
        links: [],
        succeeded_by: ["DEC-PROJ-0003"],
        resolves: ["DEC-PROJ-0003"],
        refined_by: ["DEC-PROJ-0003"],
      }),
      "",
      { conform: false },
    );

    const result = validateXrefsCore(ws.engine);

    // Both docs are indexed and the three fields DO resolve (a dangling one would be a
    // broken_id here) — they are simply never stale-checked.
    expect(result.totalDocuments).toBe(2);
    expect(result.issues).toEqual([]);
  });

  it("only stale-checks refs that start DEC-/Q-/EVID-", () => {
    // RPT- is a real id prefix in this corpus, but the stale gate does not recognise it.
    ws.writeReport("RPT-0001-drift.md", {
      doc_type: "report",
      id: "RPT-0001",
      title: "Retired report",
      report_type: "drift",
      status: "superseded",
      date: "2026-01-01",
      reporter: "agent",
      initiative: INIT,
      related_sources: ["DEC-PROJ-0001"],
    });
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0003-arch.md`,
      decision({ id: "DEC-PROJ-0003", status: "superseded" }),
      "",
      {
        conform: false,
      },
    );
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ links: ["RPT-0001", "DEC-PROJ-0003"] }), "", {
      conform: false,
    });

    const result = validateXrefsCore(ws.engine);

    // The archived decision sitting next to it in the same array IS flagged, so the loop ran.
    expect(result.totalDocuments).toBe(3);
    expect(result.issues.map(i => i.message)).toEqual([
      "links references superseded DEC-PROJ-0003 (superseded by unknown)",
    ]);
  });
});

// ── 9. The graph-loaded index ────────────────────────────────────────────────
// loadGraphIndex reconstructs a DocRecord from graph nodes + edges. It carries less
// information than a corpus scan, and the two paths therefore disagree.

describe("validateXrefsCore — graph-loaded index", () => {
  let ws: TempWorkspace;
  let graphPath: string;

  beforeEach(() => {
    ws = freshWorkspace();
    graphPath = join(ws.root, "graph.json");
  });

  afterEach(() => ws.cleanup());

  function node(id: string, status: string): Record<string, unknown> {
    return {
      id,
      doc_type: "decision",
      title: `Doc ${id}`,
      status,
      initiative: INIT,
      tags: [],
      date: "2026-01-01",
      path: join(ws.sourceRoot, INIT, "decisions", `${id}-a.md`),
    };
  }

  function writeGraph(nodes: Record<string, unknown>, edges: unknown[]): void {
    ws.writeRaw(
      graphPath,
      JSON.stringify({
        meta: {
          schema_version: GRAPH_SCHEMA_VERSION,
          built_at: "2026-01-01T00:00:00Z",
          node_count: Object.keys(nodes).length,
          edge_count: edges.length,
          scanned_dirs: [],
          source_hash: "x",
        },
        nodes,
        edges,
      }),
    );
  }

  it("cannot see body links, unlike the same corpus scanned from disk", () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision(), "Broken: [x](./gone.md).", {
      conform: false,
    });
    writeGraph({ "DEC-PROJ-0001": node("DEC-PROJ-0001", "accepted") }, []);

    const fromDisk = validateXrefsCore(ws.engine).issues.filter(i => i.type === "broken_body_link");
    expect(fromDisk).toHaveLength(1);

    const fromGraph = validateXrefsCore(ws.engine, { graphPath });
    expect(fromGraph.issues.filter(i => i.type === "broken_body_link")).toEqual([]);
    expect(fromGraph.totalDocuments).toBe(1);
  });

  it("labels a broken reference with the edge type verbatim", () => {
    writeGraph({ "DEC-PROJ-0001": node("DEC-PROJ-0001", "accepted") }, [
      { source: "DEC-PROJ-0001", target: "DEC-PROJ-9999", type: "succeeded_by" },
      { source: "DEC-PROJ-0001", target: "DEC-PROJ-9998", type: "refined_by" },
    ]);

    const messages = validateXrefsCore(ws.engine, { graphPath })
      .issues.map(i => i.message)
      .sort();

    // No "@" marker on this path — the graph loader keys edges by their raw type.
    expect(messages).toEqual([
      "refined_by references unknown ID: DEC-PROJ-9998",
      "succeeded_by references unknown ID: DEC-PROJ-9999",
    ]);
  });

  // SUSPECTED BUG: the stale check DOES fire on the graph path (an edge of type "links"
  // collides with FLAT_LINKS_KEY), but successorsOf reads `fm.succeeded_by`, and the
  // synthetic frontmatter loadGraphIndex builds carries only id/doc_type/title/status/
  // initiative/tags/date. The successor is right there in the graph as an edge, yet
  // every graph-sourced stale_ref says "unknown". The loader should populate
  // succeeded_by from its own succeeded_by edges.
  it("names the successor from the graph's own succeeded_by edge", () => {
    writeGraph(
      {
        "DEC-PROJ-0001": node("DEC-PROJ-0001", "accepted"),
        "DEC-PROJ-0002": node("DEC-PROJ-0002", "superseded"),
        "DEC-PROJ-0003": node("DEC-PROJ-0003", "accepted"),
      },
      [
        { source: "DEC-PROJ-0001", target: "DEC-PROJ-0002", type: "links" },
        { source: "DEC-PROJ-0002", target: "DEC-PROJ-0003", type: "succeeded_by" },
      ],
    );

    const stale = validateXrefsCore(ws.engine, { graphPath }).issues.filter(i => i.type === "stale_ref");

    expect(stale).toHaveLength(1);
    expect(stale[0].message).toBe("links references superseded DEC-PROJ-0002 (superseded by DEC-PROJ-0003)");
  });

  it("still emits broken_path from a graph when an edge target is path-shaped", () => {
    writeGraph({ "DEC-PROJ-0001": node("DEC-PROJ-0001", "accepted") }, [
      { source: "DEC-PROJ-0001", target: "./gone.md", type: "links" },
    ]);

    const issues = validateXrefsCore(ws.engine, { graphPath }).issues;

    // "./gone.md" is path-shaped, so it IS classified as a path and resolved against
    // the node's own directory — a graph can therefore still produce a broken_path.
    expect(issues.map(i => i.type)).toEqual(["broken_path"]);
    expect(issues[0].message).toBe("links references missing file: ./gone.md");
  });
});

// ── 10. What buildXrefIndex admits ───────────────────────────────────────────

describe("buildXrefIndex — document identity rules", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
  });

  afterEach(() => ws.cleanup());

  it("collapses two files sharing an id into one indexed document", () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision(), "", { conform: false });
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-b.md`, decision(), "", { conform: false });

    // The duplicate is invisible here (validateSourceCore is what reports it); the
    // xref index simply keeps one record for the id.
    expect(validateXrefsCore(ws.engine).totalDocuments).toBe(1);
  });

  it("indexes a document whatever its filename, so links to its id resolve", () => {
    ws.writeRaw(
      join(ws.sourceRoot, INIT, "decisions", "_template-decision.md"),
      "---\nid: DEC-PROJ-0002\ndoc_type: decision\ntitle: Template\nstatus: accepted\n---\nBody\n",
    );
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ links: ["DEC-PROJ-0002"] }), "", {
      conform: false,
    });

    const result = validateXrefsCore(ws.engine);

    expect(result.totalDocuments).toBe(2);
    expect(result.issues).toEqual([]);
  });

  it("ignores a document with frontmatter but no id — its own links are never checked", () => {
    ws.writeRaw(
      join(ws.sourceRoot, INIT, "decisions", "no-id.md"),
      '---\ndoc_type: decision\ntitle: No id\nstatus: accepted\nlinks: ["DEC-PROJ-9999"]\n---\nBroken: [x](./gone.md).\n',
    );
    // Control in the same directory carrying the SAME dangling link and the SAME broken
    // body link, so "nothing reported" cannot also mean "the walk never got here".
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0001-a.md`,
      decision({ links: ["DEC-PROJ-9999"] }),
      "Broken: [x](./gone.md).",
      { conform: false },
    );

    const result = validateXrefsCore(ws.engine);

    expect(result.totalDocuments).toBe(1);
    // Every finding belongs to the id-bearing document; the id-less file contributes none.
    expect(result.issues.map(i => `${i.id}|${i.type}`).sort()).toEqual([
      "DEC-PROJ-0001|broken_body_link",
      "DEC-PROJ-0001|broken_id",
    ]);
  });
});

// ── 11. wiki_source_drift bookkeeping ────────────────────────────────────────

describe("validateXrefsCore — wiki_source_drift bookkeeping", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0002-old.md`,
      decision({
        id: "DEC-PROJ-0002",
        status: "superseded",
        succeeded_by: ["DEC-PROJ-0003"],
      }),
      "",
      { conform: false },
    );
  });

  afterEach(() => ws.cleanup());

  it("identifies the offending page by its workspace-relative path, not an id", () => {
    ws.writeWiki("rules/page.md", wikiPage({ sources: ["DEC-PROJ-0002"] }));
    ws.reset();

    const drift = validateXrefsCore(ws.engine).issues.filter(i => i.type === "wiki_source_drift");

    expect(drift).toHaveLength(1);
    expect(drift[0].file).toBe(join("wiki", "rules", "page.md"));
    expect(drift[0].id).toBe(join("wiki", "rules", "page.md"));
    expect(drift[0].message).toBe(
      "sources cites superseded DEC-PROJ-0002 (superseded by DEC-PROJ-0003) — refresh or re-source this wiki page",
    );
  });

  it("emits one warning per `sources` entry, without deduplicating repeats", () => {
    ws.writeWiki("rules/page.md", wikiPage({ sources: ["DEC-PROJ-0002", "DEC-PROJ-0002"] }));
    ws.reset();

    const drift = validateXrefsCore(ws.engine).issues.filter(i => i.type === "wiki_source_drift");

    expect(drift).toHaveLength(2);
    expect(new Set(drift.map(i => i.message)).size).toBe(1);
  });

  it("does not drift-check skipped wiki files such as index.md", () => {
    ws.writeRaw(
      join(ws.wikiRoot, "index.md"),
      '---\ntitle: Index\nsources: [{ id: "DEC-PROJ-0002", resource: "x" }]\n---\n\n# Index\n',
    );
    // Control: the same frontmatter under a non-skipped name IS drift-checked.
    ws.writeRaw(
      join(ws.wikiRoot, "indexes.md"),
      '---\ntitle: Indexes\nsources: [{ id: "DEC-PROJ-0002", resource: "x" }]\n---\n\n# Indexes\n',
    );
    ws.reset();

    const drift = validateXrefsCore(ws.engine).issues.filter(i => i.type === "wiki_source_drift");

    expect(drift.map(i => i.file)).toEqual([join("wiki", "indexes.md")]);
  });

  // `dirs` narrows the source documents that a run judges. The index and the wiki sweep
  // cover the whole workspace, so a link or a citation that leaves the folder resolves.
  it("judges the documents in the narrowed folders against the whole workspace", () => {
    ws.writeSource(
      `${INIT}/questions/DEC-PROJ-0004-arch.md`,
      decision({
        id: "DEC-PROJ-0004",
        status: "superseded",
      }),
      "",
      { conform: false },
    );
    ws.writeWiki("rules/page.md", wikiPage({ sources: ["DEC-PROJ-0002", "DEC-PROJ-0004"] }));
    ws.reset();

    ws.writeSource(
      `${INIT}/decisions/DEC-PROJ-0005-cites.md`,
      decision({ id: "DEC-PROJ-0005", links: ["DEC-PROJ-0004"] }),
      "",
      { conform: false },
    );
    ws.reset();

    const all = validateXrefsCore(ws.engine);
    const scoped = validateXrefsCore(ws.engine, { dirs: [join(ws.sourceRoot, INIT, "decisions")] });

    expect(scoped.totalDocuments).toBeLessThan(all.totalDocuments);
    // DEC-PROJ-0004 sits outside `dirs`: the link to it resolves, and the citation of it is judged.
    const about0005 = (r: typeof all) => r.issues.filter(i => i.id === "DEC-PROJ-0005");
    expect(about0005(scoped).map(i => i.type)).toEqual(["stale_ref"]);
    expect(about0005(scoped)).toEqual(about0005(all));
    const drift = scoped.issues.filter(i => i.type === "wiki_source_drift").map(i => i.message);
    expect(drift.some(m => m.includes("superseded DEC-PROJ-0002"))).toBe(true);
    expect(drift.some(m => m.includes("superseded DEC-PROJ-0004"))).toBe(true);
  });
});

// ── 12. Manifest diagnostics ─────────────────────────────────────────────────

describe("validateInitiativeCore — manifest diagnostics", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = freshWorkspace();
  });

  afterEach(() => ws.cleanup());

  function writeManifest(slug: string, raw: string): void {
    ws.writeRaw(join(ws.sourceRoot, slug, INITIATIVE_CONFIG_FILE), raw);
    ws.reset();
  }

  const KNOWN_LIST = "name, prefix, domain, tags, recommends, hooks";
  const BASE = { prefix: "PROJ", domain: "d", tags: [], recommends: [] };

  it("lists every known key in the unknown-key error and omits the suggestion when nothing is close", async () => {
    writeManifest(INIT, JSON.stringify({ ...BASE, description: "a prose blurb" }));

    const result = await validateInitiativeCore(ws.engine);

    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].file).toBe(srcRel(INIT, INITIATIVE_CONFIG_FILE));
    expect(result.issues[0].errors).toEqual([`Unknown key "description" (known: ${KNOWN_LIST})`]);
    expect(result.issues[0].warnings).toEqual([]);
  });

  it("emits one error per unknown key, in authored order", async () => {
    writeManifest(INIT, JSON.stringify({ zebra: 1, ...BASE, tagz: [] }));

    const result = await validateInitiativeCore(ws.engine);

    expect(result.issues[0].errors).toEqual([
      `Unknown key "zebra" (known: ${KNOWN_LIST})`,
      `Unknown key "tagz" — did you mean "tags"? (known: ${KNOWN_LIST})`,
    ]);
    expect(result.totalErrors).toBe(2);
  });

  it("reports typo errors alongside schema errors on the same invalid manifest", async () => {
    writeManifest(INIT, JSON.stringify({ ...BASE, tags: "not-an-array", tagz: ["x"] }));

    const result = await validateInitiativeCore(ws.engine);

    expect(result.issues[0].errors.some(e => e.startsWith("tags:"))).toBe(true);
    expect(result.issues[0].errors).toContain(`Unknown key "tagz" — did you mean "tags"? (known: ${KNOWN_LIST})`);
    expect(result.totalErrors).toBe(2);
  });

  it("emits only the JSON error when the JSON never parses", async () => {
    writeManifest(INIT, "{ not json");

    const result = await validateInitiativeCore(ws.engine);

    expect(result.issues[0].warnings).toEqual([]);
    expect(result.issues[0].errors).toHaveLength(1);
    expect(result.issues[0].errors[0]).toMatch(/^invalid JSON: /);
  });

  it("treats an empty object manifest as invalid: prefix, domain, tags, and recommends are required", async () => {
    writeManifest(INIT, "{}");

    const result = await validateInitiativeCore(ws.engine);

    expect(result.totalInitiatives).toBe(1);
    expect(result.issues[0].errors.map(e => e.split(":")[0]).sort()).toEqual([
      "domain",
      "prefix",
      "recommends",
      "tags",
    ]);
  });

  it("accepts an authored `slug` key without suggesting anything for it", async () => {
    // `slug` is a known key (the loader injects it), but it is excluded from the
    // suggestion candidates — so it must neither error nor be proposed as a fix.
    writeManifest(INIT, JSON.stringify({ slug: "renamed", ...BASE }));

    const result = await validateInitiativeCore(ws.engine);

    expect(result.totalInitiatives).toBe(1);
    expect(result.issues).toEqual([]);
  });

  // An initiative is a folder holding initiative.json. A hidden folder under the source
  // root (tooling, scratch) is skipped; any other folder without a manifest is warned
  // about, because none of its documents is scanned.
  it("skips a hidden folder and warns about a visible folder without a manifest", async () => {
    mkdirSync(join(ws.sourceRoot, ".scratch"), { recursive: true });
    mkdirSync(join(ws.sourceRoot, "stray"), { recursive: true });
    ws.reset();

    const result = await validateInitiativeCore(ws.engine);

    expect(result.totalInitiatives).toBe(1);
    expect(result.issues.map(i => i.slug)).toEqual(["stray"]);
    expect(result.totalWarnings).toBe(1);
  });
});

// ── wiki_page_stale ────────────────────────────────────────────

describe("validateXrefsCore — wiki_page_stale", () => {
  let ws: TempWorkspace;
  beforeEach(() => {
    ws = freshWorkspace();
    ws.writeWiki("rules/page.md", wikiPage({ last_updated: "2026-02-01" }));
  });
  afterEach(() => ws.cleanup());

  const stale = (engine = ws.engine) =>
    validateXrefsCore(engine)
      .issues.filter(i => i.type === "wiki_page_stale")
      .map(i => i.message);

  it("says nothing while every source is older than the page", () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ date: "2026-02-01" }));
    ws.reset();
    expect(stale()).toEqual([]);
  });

  it("warns when a source's status date is newer than the page", () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ date: "2026-03-01" }));
    ws.reset();
    expect(stale()).toEqual([
      "DEC-PROJ-0001 changed after this page was generated (2026-03-01T00:00:00.000Z) — refresh the page",
    ]);
  });

  it("warns when git changed a source after the page was generated", () => {
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001-a.md`, decision({ date: "2026-01-01" }));
    const seen: string[] = [];
    const engine = createEngine({
      root: ws.root,
      config: presetConfig(),
      lastChanged: rel => {
        seen.push(rel);
        return "2026-04-01T10:00:00+02:00";
      },
    });
    expect(stale(engine)).toEqual([
      "DEC-PROJ-0001 changed after this page was generated (2026-04-01T08:00:00.000Z) — refresh the page",
    ]);
    expect(seen).toEqual([join("source", "initiatives", INIT, "decisions", "DEC-PROJ-0001-a.md")]);
  });
});
