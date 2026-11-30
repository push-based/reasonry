import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { validateSourceCore } from "../source.js";
import { validateWikiCore } from "../wiki.js";
import { writeWikiIndexes } from "../../wiki/index-files.js";
import { validateXrefsCore } from "../xrefs.js";
import { validate } from "../run.js";
import { TempWorkspace, okfPage } from "@push-based/wikiphant-test-utils";

// validator.test.ts already covers extractBodyLinks + validateXrefsCore body-links.
// This file complements it with validateSourceCore / validateWikiCore frontmatter
// coverage, driven against a real on-disk config-driven workspace.

// A fully-clean decision: no errors and no warnings under the fixture initiative
// (tags in vocab, links present, owners/reviewers present, recommends empty).
function validDecision(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    doc_type: "decision",
    id: "DEC-PROJ-0001",
    title: "A clean decision",
    summary: "Summary text",
    status: "accepted",
    initiative: "my-initiative",
    date: "2026-01-01",
    tags: ["topic/x"],
    owners: ["Team Alpha"],
    reviewers: ["Team Beta"],
    links: [],
    ...overrides,
  };
}

describe("validateSourceCore", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", {
      prefix: "PROJ",
      tags: ["topic/x", "kind/decision"],
      recommends: [],
    });
  });

  afterEach(() => ws.cleanup());

  it("reports no issues for a fully-valid document", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-clean.md", validDecision());
    const result = await validateSourceCore(ws.engine);
    expect(result.totalFiles).toBe(1);
    expect(result.totalErrors).toBe(0);
    expect(result.totalWarnings).toBe(0);
    expect(result.issues).toEqual([]);
  });

  it("returns zeros when no scan directories exist", async () => {
    const result = await validateSourceCore(ws.engine, { dirs: [join(ws.root, "no-such-dir")] });
    expect(result).toEqual({ totalFiles: 0, totalErrors: 0, totalWarnings: 0, issues: [] });
  });

  it("skips the files that are not documents when dirs names an initiative's folder", async () => {
    const initiative = join(ws.sourceRoot, "my-initiative");
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-clean.md", validDecision());
    ws.writeRaw(join(initiative, "AGENTS.md"), "");
    ws.writeRaw(join(initiative, "raw", "notes.md"), "# Notes\n");
    const result = await validateSourceCore(ws.engine, { dirs: [initiative] });
    expect(result).toEqual({ totalFiles: 1, totalErrors: 0, totalWarnings: 0, issues: [] });
  });

  it("flags a missing required field as an error", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-notitle.md", validDecision({ title: undefined }));
    const result = await validateSourceCore(ws.engine);
    expect(result.totalErrors).toBe(1);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].errors).toContain("Missing required field: title");
    expect(result.issues[0].warnings).toEqual([]);
  });

  it("flags an invalid status against the config vocabulary", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-badstatus.md", validDecision({ status: "bogus" }));
    const result = await validateSourceCore(ws.engine);
    const errs = result.issues.flatMap(i => i.errors);
    expect(errs.some(e => e.startsWith('Invalid status "bogus"'))).toBe(true);
  });

  it("flags a tag outside the initiative's declared vocabulary", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-badtag.md", validDecision({ tags: ["not/allowed"] }));
    const result = await validateSourceCore(ws.engine);
    const errs = result.issues.flatMap(i => i.errors);
    expect(errs).toContain(
      'Invalid tag "not/allowed" for initiative "my-initiative" (allowed: topic/x, kind/decision)',
    );
  });

  it("flags a superseded document missing succeeded_by", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-super.md", validDecision({ status: "superseded" }));
    const result = await validateSourceCore(ws.engine);
    const errs = result.issues.flatMap(i => i.errors);
    expect(errs).toContain(
      'Status is "superseded" but succeeded_by is missing; name the successor, or add a "> ⚠️ **Superseded** on DATE: reason" banner',
    );
  });

  it("does not flag a superseded document that names its successor", async () => {
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-super.md",
      validDecision({ status: "superseded", succeeded_by: ["DEC-PROJ-0002"] }),
    );
    const result = await validateSourceCore(ws.engine);
    const errs = result.issues.flatMap(i => i.errors);
    expect(errs).not.toContain(
      'Status is "superseded" but succeeded_by is missing; name the successor, or add a "> ⚠️ **Superseded** on DATE: reason" banner',
    );
  });

  // The mechanical half of intra-document consistency. Unit
  // coverage of the checks themselves is in self-consistency.test.ts; these two pin
  // the wiring: findings must surface as warnings on the file's own issue, and must
  // never become errors, because they are heuristics over prose.
  it("surfaces intra-document findings as warnings on the document", async () => {
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-census.md",
      validDecision({ summary: "Extends DEC-PROJ-0099." }),
      [
        "# DEC-PROJ-0001: A clean decision",
        "",
        "| B | N |",
        "| - | - |",
        "| a | 1 |",
        "| b | 1 |",
        "| Total | 5 |",
      ].join("\n"),
    );
    const result = await validateSourceCore(ws.engine);
    const warns = result.issues.flatMap(i => i.warnings);
    expect(result.totalErrors).toBe(0);
    expect(warns).toContainEqual(expect.stringContaining("totals 5 but its 2 rows sum to 2"));
    expect(warns).toContainEqual(expect.stringContaining("DEC-PROJ-0099"));
  });

  it("leaves a document that agrees with itself clean", async () => {
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-clean.md",
      validDecision(),
      [
        "# DEC-PROJ-0001: A clean decision",
        "",
        "| B | N |",
        "| - | - |",
        "| a | 1 |",
        "| b | 1 |",
        "| Total | 2 |",
      ].join("\n"),
    );
    const result = await validateSourceCore(ws.engine);
    expect(result.totalErrors).toBe(0);
    expect(result.totalWarnings).toBe(0);
  });

  it("reports a document with no frontmatter as an error", async () => {
    ws.writeRaw(join(ws.sourceRoot, "my-initiative/decisions/nofm.md"), "# Just a heading, no frontmatter\n");
    const result = await validateSourceCore(ws.engine);
    expect(result.totalErrors).toBe(1);
    expect(result.issues[0].id).toBe("?");
    expect(result.issues[0].errors).toContain("No YAML frontmatter found");
  });

  it("collects warnings (missing tags/links block) without errors on a draft", async () => {
    // Draft skips the owners/reviewers warnings; omitting tags + links yields exactly two warnings.
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0002-draft.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0002",
      title: "Draft decision",
      summary: "s",
      status: "draft",
      initiative: "my-initiative",
      date: "2026-01-01",
    });
    const result = await validateSourceCore(ws.engine);
    expect(result.totalErrors).toBe(0);
    expect(result.totalWarnings).toBe(2);
    expect(result.issues[0].warnings).toContain("Missing tags block (recommended for decision)");
    expect(result.issues[0].warnings).toContain("Missing links block");
  });

  it("warns on a non-standard initiative value", async () => {
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-otherinit.md",
      validDecision({ initiative: "ghost-initiative" }),
    );
    const result = await validateSourceCore(ws.engine);
    const warns = result.issues.flatMap(i => i.warnings);
    expect(warns.some(w => w.startsWith('Non-standard initiative: "ghost-initiative"'))).toBe(true);
  });

  // A colliding ID is invisible to the per-file schema check, and every downstream
  // consumer keys by id, so the second file silently shadows the first. Fail loudly.
  describe("duplicate ids", () => {
    it("errors on every file sharing an id, naming the other holders", async () => {
      ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-first.md", validDecision());
      ws.writeSource(
        "my-initiative/decisions/DEC-PROJ-0001-second.md",
        validDecision({ title: "A colliding decision" }),
      );

      const result = await validateSourceCore(ws.engine);

      expect(result.totalFiles).toBe(2);
      const dupes = result.issues.filter(i => i.errors.some(e => e.startsWith('Duplicate id "DEC-PROJ-0001"')));
      expect(dupes).toHaveLength(2);
      expect(dupes.map(i => i.file).sort()).toEqual([
        expect.stringContaining("DEC-PROJ-0001-first.md"),
        expect.stringContaining("DEC-PROJ-0001-second.md"),
      ]);
      // Each side points at the other, not at itself.
      const first = dupes.find(i => i.file.includes("first.md"))!;
      expect(first.errors[0]).toContain("second.md");
      expect(first.errors[0]).not.toContain("first.md");
      expect(result.totalErrors).toBe(2);
    });

    it("reports one error per participant when three files collide", async () => {
      for (const n of ["a", "b", "c"]) {
        ws.writeSource(`my-initiative/decisions/DEC-PROJ-0001-${n}.md`, validDecision());
      }
      const result = await validateSourceCore(ws.engine);
      expect(result.totalErrors).toBe(3);
    });

    it("adds the duplicate error alongside a file's existing schema errors", async () => {
      ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-first.md", validDecision());
      ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-broken.md", validDecision({ title: undefined }));

      const result = await validateSourceCore(ws.engine);

      const broken = result.issues.find(i => i.file.includes("broken.md"))!;
      expect(broken.errors).toContain("Missing required field: title");
      expect(broken.errors.some(e => e.startsWith('Duplicate id "DEC-PROJ-0001"'))).toBe(true);
      // 1 schema error + 2 duplicate errors (one per participant).
      expect(result.totalErrors).toBe(3);
    });

    it("stays silent on distinct ids", async () => {
      ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-one.md", validDecision());
      ws.writeSource("my-initiative/decisions/DEC-PROJ-0002-two.md", validDecision({ id: "DEC-PROJ-0002" }));

      const result = await validateSourceCore(ws.engine);

      expect(result.totalErrors).toBe(0);
      expect(result.issues).toEqual([]);
    });

    it("catches a collision across initiatives sharing an adr_prefix", async () => {
      ws.addInitiative("other-initiative", { prefix: "PROJ", tags: ["topic/x"], recommends: [] });
      ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-here.md", validDecision());
      ws.writeSource(
        "other-initiative/decisions/DEC-PROJ-0001-there.md",
        validDecision({ initiative: "other-initiative" }),
      );

      const result = await validateSourceCore(ws.engine);

      expect(result.issues.filter(i => i.errors.some(e => e.includes("Duplicate id")))).toHaveLength(2);
    });
  });

  it("strict mode fails the orchestrated run on warnings-only source", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0002-draft.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0002",
      title: "Draft decision",
      summary: "s",
      status: "draft",
      initiative: "my-initiative",
      date: "2026-01-01",
    });

    const lenient = await validate(ws.engine, "source", { strict: false });
    expect(lenient.source?.totalErrors).toBe(0);
    expect(lenient.source?.totalWarnings).toBe(2);
    expect(lenient.valid).toBe(true); // warnings don't fail a non-strict run

    const strict = await validate(ws.engine, "source", { strict: true });
    expect(strict.totalWarnings).toBe(2);
    expect(strict.valid).toBe(false); // strict fails on warnings
  });
});

// Base for a wiki page that is clean in the fixture initiative's folder (a schema-valid
// source id, no source-resolution checks).
function validWiki(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return okfPage({
    title: "A Rule Page",
    summary: "Summary of the rule",
    initiative: "my-initiative",
    category: "rule",
    intent: "enforce",
    sources: ["DEC-PROJ-0001"],
    last_updated: "2026-01-01",
    last_operation: "generate",
    ...overrides,
  });
}

describe("validateWikiCore", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", {
      prefix: "PROJ",
      tags: ["topic/x", "kind/decision"],
      recommends: [],
    });
  });

  afterEach(() => ws.cleanup());

  it("reports a valid wiki page as clean", async () => {
    ws.writeWiki("my-initiative/no-secrets.md", validWiki());
    await writeWikiIndexes(ws.engine);
    const result = await validateWikiCore(ws.engine);
    expect(result.totalFiles).toBe(1);
    expect(result.totalErrors).toBe(0);
    expect(result.totalWarnings).toBe(0);
    expect(result.issues).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("passes cleanly when no scan directory exists", async () => {
    const result = await validateWikiCore(ws.engine, { dirs: [join(ws.root, "no-such-wiki")] });
    expect(result.totalFiles).toBe(0);
    expect(result.totalErrors).toBe(0);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("takes any type in any folder of the initiative", async () => {
    // OKF has no list of types, and a type has no folder.
    ws.writeWiki("my-initiative/depots/charging.md", validWiki({ category: "Playbook" }));
    const result = await validateWikiCore(ws.engine);
    expect(result.totalErrors).toBe(0);
    expect(result.issues.flatMap(i => i.warnings).filter(w => !w.startsWith("index.md"))).toEqual([]);
  });

  it("flags a page at the wiki root: it has no initiative", async () => {
    ws.writeWiki("stray.md", validWiki());
    const result = await validateWikiCore(ws.engine);
    expect(result.issues.flatMap(i => i.errors)).toEqual([
      "A wiki page belongs in an initiative's folder under the wiki root, such as wiki/<initiative>/",
    ]);
  });

  it("warns when index.md fell behind the pages, until it is written again", async () => {
    ws.writeWiki("my-initiative/no-secrets.md", validWiki());
    const stale = await validateWikiCore(ws.engine);
    expect(stale.issues.map(i => [i.file, i.warnings])).toEqual([
      ["wiki/index.md", ["index.md does not match the pages of its folder: rebuild the graph to write it"]],
      [
        "wiki/my-initiative/index.md",
        ["index.md does not match the pages of its folder: rebuild the graph to write it"],
      ],
    ]);
    expect(await writeWikiIndexes(ws.engine)).toBe(2);
    expect((await validateWikiCore(ws.engine)).issues).toEqual([]);
  });

  it("flags a source id that does not match any known pattern", async () => {
    ws.writeWiki("my-initiative/bad-source.md", validWiki({ sources: ["NOTASOURCE"] }));
    const result = await validateWikiCore(ws.engine);
    const errs = result.issues.flatMap(i => i.errors);
    expect(errs.some(e => e.startsWith('Invalid source ID format: "NOTASOURCE"'))).toBe(true);
    expect(result.valid).toBe(false);
  });

  it("flags a missing required wiki field", async () => {
    ws.writeWiki("my-initiative/no-description.md", validWiki({ summary: undefined }));
    const result = await validateWikiCore(ws.engine);
    const errs = result.issues.flatMap(i => i.errors);
    expect(errs).toContain("Missing required field: description");
    expect(result.valid).toBe(false);
  });

  it("reports a wiki page with no frontmatter as an error", async () => {
    ws.writeRaw(join(ws.wikiRoot, "my-initiative/nofm.md"), "# Heading only, no frontmatter\n");
    const result = await validateWikiCore(ws.engine);
    expect(result.totalErrors).toBe(1);
    expect(result.issues[0].title).toBe("?");
    expect(result.issues[0].errors).toContain("No YAML frontmatter found");
  });

  it("warns (not errors) on a folder that is no initiative, and strict fails", async () => {
    ws.writeWiki("ghost-initiative/page.md", validWiki());
    await writeWikiIndexes(ws.engine);

    const lenient = await validateWikiCore(ws.engine);
    expect(lenient.totalErrors).toBe(0);
    expect(lenient.issues.flatMap(i => i.warnings)).toEqual([
      'Non-standard initiative: "ghost-initiative" (expected: my-initiative)',
    ]);
    expect(lenient.valid).toBe(true);

    const strict = await validateWikiCore(ws.engine, { strict: true });
    expect(strict.valid).toBe(false); // strict fails on warnings
  });

  it("with checkSources, warns only for source ids absent from source/ docs", async () => {
    // On-disk source doc supplies DEC-PROJ-0001; DEC-PROJ-0009 is unresolved.
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-real.md", validDecision());
    ws.writeWiki("my-initiative/mixed-sources.md", validWiki({ sources: ["DEC-PROJ-0001", "DEC-PROJ-0009"] }));
    const result = await validateWikiCore(ws.engine, { checkSources: true });
    const warns = result.issues.flatMap(i => i.warnings);
    expect(warns).toContain('Source ID "DEC-PROJ-0009" not found in source/ documents');
    expect(warns).not.toContain('Source ID "DEC-PROJ-0001" not found in source/ documents');
  });

  // Regression: charter/context/plan docs carry a bare id on disk (CHARTER) but the
  // document store exposes them as <initiative>/<id>, which is what wiki pages cite.
  // The resolver used to compare raw ids only, so `my-initiative/CHARTER` was reported
  // missing even though read_document resolves it.
  it("with checkSources, resolves namespaced charter/plan ids to their bare on-disk id", async () => {
    ws.writeSource("my-initiative/context/charter.md", {
      doc_type: "charter",
      id: "CHARTER",
      title: "Charter",
      summary: "Initiative charter.",
      status: "accepted",
      initiative: "my-initiative",
      tags: [],
      owners: ["Team Alpha"],
      date: "2026-01-01",
    });
    ws.writeSource("my-initiative/plan/roadmap.md", {
      doc_type: "plan",
      id: "PLAN-ROADMAP",
      title: "Roadmap",
      summary: "Initiative roadmap.",
      status: "accepted",
      initiative: "my-initiative",
      tags: [],
      owners: ["Team Alpha"],
      date: "2026-01-01",
    });
    ws.writeWiki(
      "my-initiative/namespaced-sources.md",
      validWiki({ sources: ["my-initiative/CHARTER", "my-initiative/PLAN-ROADMAP", "other-initiative/CHARTER"] }),
    );
    const result = await validateWikiCore(ws.engine, { checkSources: true });
    const warns = result.issues.flatMap(i => i.warnings);
    expect(warns).not.toContain('Source ID "my-initiative/CHARTER" not found in source/ documents');
    expect(warns).not.toContain('Source ID "my-initiative/PLAN-ROADMAP" not found in source/ documents');
    expect(warns).toContain('Source ID "other-initiative/CHARTER" not found in source/ documents');
  });
});

// ── Provenance completeness ────────────────────────────────────
// When an initiative declares any provenance/* tag in its vocabulary it is
// "provenance-enabled", and every source doc of a tagged type should carry one.
// The lint keys off the reserved `provenance/` prefix — no separate config flag.

describe("validateSourceCore — provenance completeness", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = new TempWorkspace();
    ws.addInitiative("prov-initiative", {
      prefix: "PROV",
      tags: ["topic/x", "provenance/first-party", "provenance/derived"],
      recommends: [],
    });
  });

  afterEach(() => ws.cleanup());

  it("warns when a doc in a provenance-enabled initiative omits a provenance/* tag", async () => {
    ws.writeSource(
      "prov-initiative/decisions/DEC-PROV-0001-x.md",
      validDecision({ id: "DEC-PROV-0001", initiative: "prov-initiative", tags: ["topic/x"] }),
    );
    const warns = (await validateSourceCore(ws.engine)).issues.flatMap(i => i.warnings);
    expect(warns.some(w => w.includes("Missing provenance/* tag"))).toBe(true);
  });

  it("stays silent when the doc carries a provenance/* tag", async () => {
    ws.writeSource(
      "prov-initiative/decisions/DEC-PROV-0002-x.md",
      validDecision({
        id: "DEC-PROV-0002",
        initiative: "prov-initiative",
        tags: ["topic/x", "provenance/first-party"],
      }),
    );
    const warns = (await validateSourceCore(ws.engine)).issues.flatMap(i => i.warnings);
    expect(warns.some(w => w.includes("Missing provenance/* tag"))).toBe(false);
  });

  it("does not warn for an initiative with no provenance vocabulary", async () => {
    ws.addInitiative("plain-initiative", { prefix: "PLAIN", tags: ["topic/x"], recommends: [] });
    ws.writeSource(
      "plain-initiative/decisions/DEC-PLAIN-0001-x.md",
      validDecision({ id: "DEC-PLAIN-0001", initiative: "plain-initiative", tags: ["topic/x"] }),
    );
    const warns = (await validateSourceCore(ws.engine)).issues.flatMap(i => i.warnings);
    expect(warns.some(w => w.includes("Missing provenance/* tag"))).toBe(false);
  });
});

// ── Wiki-source-drift ──────────────────────────────────────────
// An active wiki page whose `sources` cite a source doc that is no longer live
// (superseded, rejected, resolved, …) is stale. Detection lives in validateXrefsCore (mirrors
// the source-side stale_ref check) and is reported as a `wiki_source_drift` warning.

describe("validateXrefsCore — wiki-source-drift", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", {
      prefix: "PROJ",
      tags: ["topic/x", "kind/decision"],
      recommends: [],
    });
  });

  afterEach(() => ws.cleanup());

  it("warns when a wiki page cites a superseded source (naming its replacement)", () => {
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-old.md",
      validDecision({ id: "DEC-PROJ-0001", status: "superseded", succeeded_by: ["DEC-PROJ-0002"] }),
    );
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0002-new.md",
      validDecision({ id: "DEC-PROJ-0002", status: "accepted" }),
    );
    ws.writeWiki("my-initiative/page.md", validWiki({ sources: ["DEC-PROJ-0001"] }));
    ws.reset();

    const drift = validateXrefsCore(ws.engine).issues.filter(i => i.type === "wiki_source_drift");
    expect(drift).toHaveLength(1);
    expect(drift[0].severity).toBe("warning");
    expect(drift[0].message).toContain("superseded DEC-PROJ-0001");
    expect(drift[0].message).toContain("DEC-PROJ-0002");
  });

  it("warns when a wiki page cites a source superseded with no successor", () => {
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0003-arch.md",
      validDecision({ id: "DEC-PROJ-0003", status: "superseded" }),
    );
    ws.writeWiki("my-initiative/page.md", validWiki({ sources: ["DEC-PROJ-0003"] }));
    ws.reset();

    const drift = validateXrefsCore(ws.engine).issues.filter(i => i.type === "wiki_source_drift");
    expect(drift).toHaveLength(1);
    expect(drift[0].message).toContain("superseded DEC-PROJ-0003 (superseded by unknown)");
  });

  it("warns when a wiki page cites a rejected source", () => {
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0004-no.md",
      validDecision({ id: "DEC-PROJ-0004", status: "rejected" }),
    );
    ws.writeWiki("my-initiative/page.md", validWiki({ sources: ["DEC-PROJ-0004"] }));
    ws.reset();

    const drift = validateXrefsCore(ws.engine).issues.filter(i => i.type === "wiki_source_drift");
    expect(drift.map(i => i.message)).toEqual([
      "sources cites rejected DEC-PROJ-0004 — refresh or re-source this wiki page",
    ]);
  });

  it("stays silent when the cited source is a resolved question: it records how the question was settled", () => {
    ws.writeSource(
      "my-initiative/questions/Q-PROJ-0001-q.md",
      validDecision({ doc_type: "question", id: "Q-PROJ-0001", status: "resolved" }),
    );
    ws.writeWiki("my-initiative/page.md", validWiki({ sources: ["Q-PROJ-0001"] }));
    ws.reset();

    expect(validateXrefsCore(ws.engine).issues.filter(i => i.type === "wiki_source_drift")).toEqual([]);
  });

  it("stays silent when the cited source is current", () => {
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-clean.md",
      validDecision({ id: "DEC-PROJ-0001", status: "accepted" }),
    );
    ws.writeWiki("my-initiative/page.md", validWiki({ sources: ["DEC-PROJ-0001"] }));
    ws.reset();

    const drift = validateXrefsCore(ws.engine).issues.filter(i => i.type === "wiki_source_drift");
    expect(drift).toHaveLength(0);
  });

  it("does not flag drift for a source absent from the corpus (existence checked elsewhere)", () => {
    ws.writeWiki("my-initiative/page.md", validWiki({ sources: ["DEC-PROJ-9999"] }));
    ws.reset();

    const drift = validateXrefsCore(ws.engine).issues.filter(i => i.type === "wiki_source_drift");
    expect(drift).toHaveLength(0);
  });
});

describe("validateXrefsCore — body links on wiki pages", () => {
  it("warns on a page's link to a page that doesn't exist, and not on one that does", () => {
    const ws = new TempWorkspace();
    ws.writeWiki("guides/caching.md", { title: "Caching" }, "# Caching");
    ws.writeWiki("guides/overview.md", { title: "Overview" }, "See [caching](caching.md) and [old](removed.md).");
    ws.reset();

    const broken = validateXrefsCore(ws.engine).issues.filter(i => i.type === "broken_body_link");
    expect(broken.map(i => [i.file, i.message])).toEqual([
      ["wiki/guides/overview.md", "body link references missing file: removed.md"],
    ]);
    ws.cleanup();
  });
});

describe("validateWikiCore — sources[].resource", () => {
  it("warns when a source's resource names no file, and only when sources are checked", async () => {
    const ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x", "kind/decision"], recommends: [] });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-a.md",
      validDecision({ id: "DEC-PROJ-0001", status: "accepted" }),
    );
    // OKF v0.3 §6: a path resolves from the page's directory, or from the wiki root after a leading `/`.
    const real = "../../source/initiatives/my-initiative/decisions/DEC-PROJ-0001-a.md";
    const source = (resource: string) => validWiki({ sources: [{ id: "DEC-PROJ-0001", resource }] });
    ws.writeWiki("my-initiative/ok.md", source(real));
    ws.writeWiki("my-initiative/rooted.md", source("/my-initiative/ok.md"));
    ws.writeWiki("my-initiative/url.md", source("https://example.com/decision"));
    ws.writeWiki("my-initiative/from-root.md", source(real.slice(3)));
    ws.writeWiki("my-initiative/moved.md", source("../source/gone.md"));
    await writeWikiIndexes(ws.engine);
    ws.reset();

    const checked = await validateWikiCore(ws.engine, { checkSources: true });
    expect(checked.issues.map(i => [i.file, i.warnings])).toEqual([
      ["wiki/my-initiative/from-root.md", [`Source "DEC-PROJ-0001" resource not found: ${real.slice(3)}`]],
      ["wiki/my-initiative/moved.md", ['Source "DEC-PROJ-0001" resource not found: ../source/gone.md']],
    ]);
    const unchecked = await validateWikiCore(ws.engine);
    expect(unchecked.issues.flatMap(i => i.warnings)).toEqual([]);
    ws.cleanup();
  });
});
