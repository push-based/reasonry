import { describe, it, expect, afterEach } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { TempWorkspace, presetConfig } from "@push-based/wikiphant-test-utils";
import { createEngine } from "@push-based/wikiphant-core/kernel/engine.js";
import { getAllDocuments } from "@push-based/wikiphant-core/features/documents/store.js";
import { readDocumentTool } from "../read-document.js";
import { listDocumentsTool } from "../list-documents.js";
import { searchTool } from "../search.js";
import { scaffoldDocumentTool } from "../scaffold-document.js";
import { reportIssueTool } from "../report-issue.js";
import { validateTool } from "../validate.js";
import type { ToolResult } from "../../tool-types.js";

// The tool handlers are thin wrappers over the engine. Each returns
// { content: [{type:"text", text}], isError? }. We drive them directly with a
// plain args object (the MCP framework normally applies the zod defaults, so we
// pass any option we rely on explicitly rather than trusting a default here).

let ws: TempWorkspace;
afterEach(() => ws?.cleanup());

/** First text block of a tool result. */
function text(r: ToolResult): string {
  return r.content.map(c => c.text).join("\n");
}

/** Build a workspace with one initiative and a representative set of docs. */
function setup(): TempWorkspace {
  const w = new TempWorkspace();
  w.addInitiative("my-initiative", {
    prefix: "PROJ",
    tags: ["topic/performance", "kind/decision"],
    recommends: ["summary"],
  });

  w.writeSource(
    "my-initiative/decisions/DEC-PROJ-0001-caching.md",
    {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "Adopt caching layer",
      summary: "We adopt a caching layer to improve performance.",
      status: "accepted",
      initiative: "my-initiative",
      tags: ["topic/performance"],
      owners: ["Team Alpha"],
      reviewers: ["Team Beta"],
      date: "2026-01-01",
      links: [],
    },
    "# DEC-PROJ-0001: Adopt caching layer\n\nWe decided to add a caching layer for performance.",
  );

  w.writeSource(
    "my-initiative/questions/Q-PROJ-0001-async.md",
    {
      doc_type: "question",
      id: "Q-PROJ-0001",
      title: "Propose async pipeline",
      summary: "Proposal for an async processing pipeline.",
      status: "open",
      initiative: "my-initiative",
      tags: ["kind/decision"],
      date: "2026-01-02",
      links: [],
    },
    "# Q-PROJ-0001: Propose async pipeline\n\nWe propose an async pipeline.",
  );

  w.writeSource(
    "my-initiative/evidence/EVID-PROJ-0001-bench.md",
    {
      doc_type: "evidence",
      id: "EVID-PROJ-0001",
      title: "Performance benchmark results",
      summary: "Benchmarks show 2x throughput improvement.",
      status: "active",
      initiative: "my-initiative",
      tags: ["topic/performance"],
      owners: ["Team Alpha"],
      reviewers: ["Team Gamma"],
      date: "2026-01-03",
      links: [],
    },
    "# EVID-PROJ-0001: Performance benchmark results\n\nThe caching layer doubled performance.",
  );

  // A per-initiative doc (charter) — its store id is namespaced (my-initiative/CHARTER).
  w.writeSource(
    "my-initiative/context/charter.md",
    {
      doc_type: "charter",
      id: "CHARTER",
      title: "My Initiative Charter",
      summary: "Charter for my initiative.",
      status: "active",
      initiative: "my-initiative",
      date: "2026-01-01",
      links: [],
    },
    "# My Initiative Charter\n\nMission statement.",
  );

  // Pick up freshly written files (30s cache + search index).
  w.reset();
  return w;
}

// ── read_document ────────────────────────────────────────────────────────────

describe("read_document tool", () => {
  it("returns rendered metadata + body for a known decision id", async () => {
    ws = setup();
    const r = await readDocumentTool(ws.engine).handler({ id: "DEC-PROJ-0001" });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("DEC-PROJ-0001");
    expect(t).toContain("Adopt caching layer");
    expect(t).toContain("- **Type:** decision");
    expect(t).toContain("- **Status:** accepted");
    expect(t).toContain("- **Initiative:** my-initiative");
    expect(t).toContain("- **Tags:** topic/performance");
    expect(t).toContain("- **Summary:** We adopt a caching layer to improve performance.");
    // Body appears after the metadata separator.
    expect(t).toContain("We decided to add a caching layer for performance.");
  });

  it("prints every frontmatter field, including the ones the engine doesn't model", async () => {
    ws = setup();
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0007-review.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0007",
        title: "Review cadence",
        summary: "Reviews happen monthly.",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["kind/decision"],
        owners: ["Team Alpha"],
        reviewers: ["Team Beta", "Team Gamma"],
        date: "2026-01-01",
        links: ["DEC-PROJ-0001"],
        review_after: "2026-06-01",
      },
      "# DEC-PROJ-0007: Review cadence\n\nMonthly.",
    );
    const t = text(await readDocumentTool(ws.engine).handler({ id: "DEC-PROJ-0007" }));

    expect(t).toContain("- **owners:** Team Alpha");
    expect(t).toContain("- **reviewers:** Team Beta, Team Gamma");
    expect(t).toContain("- **links:** DEC-PROJ-0001");
    expect(t).toContain("- **review_after:** 2026-06-01");
    // Fields with a rendered line of their own aren't repeated under their raw key.
    expect(t).not.toContain("- **status:**");
    expect(t).not.toContain("- **doc_type:**");
  });

  it("resolves a bare id to a namespaced per-initiative doc via suffix match", async () => {
    ws = setup();
    const r = await readDocumentTool(ws.engine).handler({ id: "CHARTER" });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    // Charter ids are namespaced in the store, so the rendered header uses the
    // namespaced id even though we looked it up by the bare "CHARTER".
    expect(t).toContain("my-initiative/CHARTER");
    expect(t).toContain("My Initiative Charter");
    expect(t).toContain("- **Type:** charter");
  });

  it("returns an error result for an unknown id", async () => {
    ws = setup();
    const r = await readDocumentTool(ws.engine).handler({ id: "DEC-PROJ-9999" });

    expect(r.isError).toBe(true);
    expect(text(r)).toBe("Document not found: DEC-PROJ-9999");
  });

  it("surfaces a Succeeded by field when the document records one", async () => {
    ws = setup();
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0009-old-caching.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0009",
        title: "Old caching approach",
        summary: "Superseded caching approach.",
        status: "superseded",
        initiative: "my-initiative",
        tags: ["topic/performance"],
        date: "2025-01-01",
        succeeded_by: ["DEC-PROJ-0001"],
        links: [],
      },
      "# Old caching approach\n\nReplaced by the current decision.",
    );
    ws.reset();

    const r = await readDocumentTool(ws.engine).handler({ id: "DEC-PROJ-0009" });
    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("- **Status:** superseded");
    expect(t).toContain("- **Succeeded by:** DEC-PROJ-0001");
  });

  it("omits the Succeeded by field for a current document", async () => {
    ws = setup();
    const r = await readDocumentTool(ws.engine).handler({ id: "DEC-PROJ-0001" });
    expect(text(r)).not.toContain("Succeeded by");
  });
});

// ── list_documents ─────────────────────────────────────────────────────────────

describe("list_documents tool", () => {
  it("lists all documents with a flat rendering when no filter is given", async () => {
    ws = setup();
    const r = await listDocumentsTool(ws.engine).handler({});

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("Found 4 documents.");
    expect(t).toContain("DEC-PROJ-0001");
    expect(t).toContain("Q-PROJ-0001");
    expect(t).toContain("EVID-PROJ-0001");
    expect(t).toContain("my-initiative/CHARTER");
    // Flat line format includes doc_type + status.
    expect(t).toContain("**DEC-PROJ-0001** (decision, accepted) — Adopt caching layer");
  });

  it("filters by doc_type", async () => {
    ws = setup();
    const r = await listDocumentsTool(ws.engine).handler({ doc_type: "decision" });

    const t = text(r);
    expect(t).toContain("Found 1 documents.");
    expect(t).toContain("DEC-PROJ-0001");
    expect(t).not.toContain("Q-PROJ-0001");
    expect(t).not.toContain("EVID-PROJ-0001");
  });

  it("filters by status", async () => {
    ws = setup();
    const r = await listDocumentsTool(ws.engine).handler({ status: "open" });

    const t = text(r);
    expect(t).toContain("Found 1 documents.");
    expect(t).toContain("Q-PROJ-0001");
    expect(t).not.toContain("DEC-PROJ-0001");
  });

  it("filters by a status array (match any)", async () => {
    ws = setup();
    const r = await listDocumentsTool(ws.engine).handler({ status: ["open", "active"] });

    const t = text(r);
    expect(t).toContain("Found 3 documents.");
    expect(t).toContain("Q-PROJ-0001"); // open
    expect(t).toContain("EVID-PROJ-0001"); // active
    expect(t).toContain("CHARTER"); // active
    expect(t).not.toContain("DEC-PROJ-0001");
  });

  it("excludes statuses via exclude_status", async () => {
    ws = setup();
    const r = await listDocumentsTool(ws.engine).handler({ exclude_status: ["accepted", "active"] });

    const t = text(r);
    expect(t).toContain("Found 1 documents.");
    expect(t).toContain("Q-PROJ-0001");
    expect(t).not.toContain("DEC-PROJ-0001");
    expect(t).not.toContain("EVID-PROJ-0001");
  });

  it("filters by tags (match any)", async () => {
    ws = setup();
    const r = await listDocumentsTool(ws.engine).handler({ tags: ["topic/performance"] });

    const t = text(r);
    expect(t).toContain("Found 2 documents.");
    expect(t).toContain("DEC-PROJ-0001");
    expect(t).toContain("EVID-PROJ-0001");
    expect(t).not.toContain("Q-PROJ-0001");
  });

  it("groups results with group_by=doc_type", async () => {
    ws = setup();
    const r = await listDocumentsTool(ws.engine).handler({ group_by: "doc_type" });

    const t = text(r);
    expect(t).toContain("Found 4 documents.");
    expect(t).toContain("## decision (1)");
    expect(t).toContain("## question (1)");
    expect(t).toContain("## evidence (1)");
    expect(t).toContain("## charter (1)");
  });

  it("returns a no-match message when nothing satisfies the filter", async () => {
    ws = setup();
    const r = await listDocumentsTool(ws.engine).handler({ doc_type: "does-not-exist" });

    expect(r.isError).toBeFalsy();
    expect(text(r)).toBe("No documents match the given filters.");
  });
});

// ── search ───────────────────────────────────────────────────────────────────

describe("search tool", () => {
  it("returns full-text hits for a query", async () => {
    ws = setup();
    const tool = searchTool(ws.engine);
    const r = await tool.handler({ query: "caching" });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).not.toContain("No results found");
    expect(t).toContain("DEC-PROJ-0001");
    expect(t).toContain("Score:");
  });

  it("honours the doc_type filter, excluding other matching types", async () => {
    ws = setup();
    const tool = searchTool(ws.engine);
    // "performance" appears in both the decision and the evidence document; the evidence filter
    // must drop the decision from the results.
    const r = await tool.handler({ query: "performance", doc_type: "evidence" });

    const t = text(r);
    expect(t).toContain("EVID-PROJ-0001");
    expect(t).not.toContain("DEC-PROJ-0001");
  });

  it("honours a status array and exclude_status", async () => {
    ws = setup();
    const tool = searchTool(ws.engine);

    // "performance" matches the decision (accepted) and the evidence document (active).
    const set = await tool.handler({ query: "performance", status: ["accepted", "active"] });
    const t = text(set);
    expect(t).toContain("DEC-PROJ-0001");
    expect(t).toContain("EVID-PROJ-0001");

    const excluded = await tool.handler({ query: "performance", exclude_status: ["accepted", "active"] });
    expect(text(excluded)).toBe('No results found for "performance".');
  });

  it("returns a no-results message for an unmatched query", async () => {
    ws = setup();
    const tool = searchTool(ws.engine);
    const r = await tool.handler({ query: "qzxwvktjbh" });

    expect(r.isError).toBeFalsy();
    expect(text(r)).toBe('No results found for "qzxwvktjbh".');
  });
});

// ── scaffold_document ──────────────────────────────────────────────────────────

describe("scaffold_document tool", () => {
  it("dry-runs by default: previews the next id without writing a file", async () => {
    ws = setup();
    const r = await scaffoldDocumentTool(ws.engine).handler({
      type: "decision",
      initiative: "my-initiative",
      title: "New scaling decision",
      tags: ["topic/performance"],
    });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("🔍 Preview (dry run)");
    // Existing DEC-PROJ-0001 → next auto-incremented id is 0002.
    expect(t).toContain("**ID:** DEC-PROJ-0002");
    expect(t).toContain("doc_type: decision");
    expect(t).toContain("New scaling decision");

    // Nothing was written to disk.
    const expected = join(ws.sourceRoot, "my-initiative/decisions/DEC-PROJ-0002-new-scaling-decision.md");
    expect(existsSync(expected)).toBe(false);
  });

  it("writes the file when execute=true", async () => {
    ws = setup();
    const r = await scaffoldDocumentTool(ws.engine).handler({
      type: "question",
      initiative: "my-initiative",
      title: "Async retry policy",
      tags: ["kind/decision"],
      execute: true,
    });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("✅ Created");
    expect(t).toContain("**ID:** Q-PROJ-0002");

    const expected = join(ws.sourceRoot, "my-initiative/questions/Q-PROJ-0002-async-retry-policy.md");
    expect(existsSync(expected)).toBe(true);

    // The store picks up the new document after cache invalidation.
    const all = await getAllDocuments(ws.engine, true);
    expect(all.some(d => d.id === "Q-PROJ-0002")).toBe(true);
  });

  it("returns an error result for an unknown initiative", async () => {
    ws = setup();
    const r = await scaffoldDocumentTool(ws.engine).handler({
      type: "decision",
      initiative: "ghost-initiative",
      title: "Nope",
    });

    expect(r.isError).toBe(true);
    const t = text(r);
    expect(t).toContain("Scaffold error:");
    expect(t).toContain("initiative must be one of");
  });

  it("returns an error result for a tag outside the initiative vocabulary", async () => {
    ws = setup();
    const r = await scaffoldDocumentTool(ws.engine).handler({
      type: "decision",
      initiative: "my-initiative",
      title: "Bad tag",
      tags: ["bogus/tag"],
    });

    expect(r.isError).toBe(true);
    expect(text(r)).toContain("Invalid tag=bogus/tag");
  });
});

// ── report_issue ─────────────────────────────────────────────────────────────

describe("report_issue tool", () => {
  it("dry-runs by default: previews the report without writing a file", async () => {
    ws = setup();
    const r = await reportIssueTool(ws.engine).handler({
      type: "drift",
      related_sources: ["DEC-PROJ-0001"],
      description: "The code no longer uses the caching layer described in the decision.",
    });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("🔍 Preview (dry run)");
    expect(t).toContain("**Report ID:** RPT-0001");
    expect(t).toContain("report_type: drift");
    expect(t).toContain("DEC-PROJ-0001");
    expect(t).toContain("The code no longer uses the caching layer");

    const expected = join(ws.root, "source/reports/RPT-0001-dec-proj-0001-drift.md");
    expect(existsSync(expected)).toBe(false);
  });

  it("writes the report file when execute=true", async () => {
    ws = setup();
    const r = await reportIssueTool(ws.engine).handler({
      type: "contradiction",
      related_sources: ["DEC-PROJ-0001", "EVID-PROJ-0001"],
      description: "The decision and the evidence disagree about throughput numbers.",
      reporter: "agent/consumer-repo",
      execute: true,
    });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("✅ Created");
    expect(t).toContain("**Report ID:** RPT-0001");
    expect(t).toContain('reporter: "agent/consumer-repo"');

    const expected = join(ws.root, "source/reports/RPT-0001-dec-proj-0001-contradiction.md");
    expect(existsSync(expected)).toBe(true);
  });

  it("returns an error result when a related source does not resolve", async () => {
    ws = setup();
    const r = await reportIssueTool(ws.engine).handler({
      type: "drift",
      related_sources: ["DEC-PROJ-9999"],
      description: "References a document that does not exist.",
    });

    expect(r.isError).toBe(true);
    const t = text(r);
    expect(t).toContain("Report error:");
    expect(t).toContain("INVALID_SOURCE_ID");
    expect(t).toContain("DEC-PROJ-9999");
  });

  it("caps the size of every text field in its schema", () => {
    ws = setup();
    const schema = z.object(reportIssueTool(ws.engine).schema);
    const args = { type: "drift", related_sources: ["DEC-PROJ-0001"], description: "x" };
    expect(schema.safeParse(args).success).toBe(true);
    expect(schema.safeParse({ ...args, description: "x".repeat(20_001) }).success).toBe(false);
    expect(schema.safeParse({ ...args, context: "x".repeat(20_001) }).success).toBe(false);
    expect(schema.safeParse({ ...args, reporter: "x".repeat(201) }).success).toBe(false);
  });
});

// ── validate ─────────────────────────────────────────────────────────────────

describe("validate tool", () => {
  it("reports a clean workspace as valid with all checks passing", async () => {
    ws = setup();
    const r = await validateTool(ws.engine).handler({ target: "all", strict: false });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("# Validation Report (all)");
    expect(t).toContain("**Valid:** Yes");
    expect(t).toContain("**Errors:** 0 | **Warnings:** 0");
    expect(t).toContain("✅ All checks passed.");
  });

  it("surfaces source frontmatter errors and marks the workspace invalid", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", {
      prefix: "PROJ",
      tags: ["topic/performance"],
    });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-bad.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Bad status doc",
        status: "bogus-status",
        initiative: "my-initiative",
        tags: ["topic/performance"],
        owners: ["Team Alpha"],
        reviewers: ["Team Beta"],
        date: "2026-01-01",
        links: [],
      },
      "# Bad\n\nInvalid status value.",
    );
    ws.reset();

    const r = await validateTool(ws.engine).handler({ target: "source", strict: false });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("# Validation Report (source)");
    expect(t).toContain("**Valid:** No");
    expect(t).toContain("## Source Issues");
    expect(t).toContain('Invalid status "bogus-status"');
    expect(t).not.toContain("✅ All checks passed.");

    // dirs scopes the scan: pointed at a clean sibling directory, the same
    // workspace validates clean because the bad doc is outside the scope.
    ws.writeSource(
      "my-initiative/evidence/EVID-PROJ-0001-clean.md",
      {
        doc_type: "evidence",
        id: "EVID-PROJ-0001",
        title: "Clean evidence",
        summary: "Clean.",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/performance"],
        owners: ["Team Alpha"],
        reviewers: ["Team Beta"],
        date: "2026-01-02",
        links: [],
      },
      "# Clean\n\nEvidence body.",
    );
    ws.reset();
    const scoped = await validateTool(ws.engine).handler({
      target: "source",
      strict: false,
      dirs: ["source/initiatives/my-initiative/evidence"],
    });
    const st = text(scoped);
    expect(st).toContain("**Valid:** Yes");
    expect(st).not.toContain("bogus-status");
  });

  it("rejects dirs with targets that perform no directory scan", async () => {
    ws = setup();
    await expect(validateTool(ws.engine).handler({ target: "all", strict: false, dirs: ["source"] })).rejects.toThrow(
      /`dirs` cannot be combined with target "all"/,
    );
    await expect(
      validateTool(ws.engine).handler({ target: "initiative", strict: false, dirs: ["source"] }),
    ).rejects.toThrow(/`dirs` cannot be combined with target "initiative"/);
  });

  it("reports a wiki page missing frontmatter as an error", async () => {
    ws = new TempWorkspace();
    // Raw wiki file with no frontmatter block.
    ws.writeRaw(join(ws.wikiRoot, "rules", "bad.md"), "# Heading only\n\nNo frontmatter here.\n");
    ws.reset();

    const r = await validateTool(ws.engine).handler({ target: "wiki", strict: false });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("# Validation Report (wiki)");
    expect(t).toContain("**Valid:** No");
    expect(t).toContain("## Wiki Issues");
    expect(t).toContain("No YAML frontmatter found");
  });

  // Regression: the tool used to call the wiki core without checkSources/checkIndex,
  // so a wiki page citing a source id that does not exist validated clean through
  // MCP (format regex only) while `scripts/check.ts` flagged it. The tool must
  // resolve ids and check index membership exactly like the CLI sweep.
  it("wiki target resolves cited source ids and flags a dangling one", async () => {
    ws = setup();
    ws.writeWiki("rules/dangling-source.md", {
      title: "Dangling source page",
      summary: "Cites one real and one nonexistent source.",
      initiative: "my-initiative",
      category: "rule",
      intent: "enforce",
      sources: [
        { id: "DEC-PROJ-0001", resource: "x" },
        { id: "DEC-PROJ-0099", resource: "x" },
      ],
      last_updated: "2026-01-01",
      last_operation: "generate",
    });
    ws.writeRaw(join(ws.wikiRoot, "index.md"), "# Index\n\n- [Dangling](rules/dangling-source.md)\n");
    ws.reset();

    for (const target of ["wiki", "all"] as const) {
      const t = text(await validateTool(ws.engine).handler({ target, strict: false }));
      expect(t).toContain('Source ID "DEC-PROJ-0099" not found in source/ documents');
      expect(t).not.toContain('Source ID "DEC-PROJ-0001" not found');
    }

    // strict promotes the unresolved id to a failing result
    const strict = text(await validateTool(ws.engine).handler({ target: "wiki", strict: true }));
    expect(strict).toContain("**Valid:** No");
  });

  it("wiki target flags a bundle index without the OKF version", async () => {
    ws = setup();
    ws.writeRaw(join(ws.wikiRoot, "index.md"), "# Index\n");
    ws.reset();

    const t = text(await validateTool(ws.engine).handler({ target: "wiki", strict: false }));
    expect(t).toContain('index.md must declare okf_version: "0.3" in its frontmatter');
  });
});

describe("list_documents date filters", () => {
  // setup() dates: decision 2026-01-01, open question 2026-01-02, evidence document 2026-01-03, charter 2026-01-01.
  it("date_since keeps documents whose date is on or after the day", async () => {
    ws = setup();
    const t = text(await listDocumentsTool(ws.engine).handler({ date_since: "2026-01-02" }));
    expect(t).toContain("Found 2 documents.");
    expect(t).toContain("Q-PROJ-0001");
    expect(t).toContain("EVID-PROJ-0001");
  });

  it("changed_since keeps documents committed on or after the day, and uncommitted ones", async () => {
    ws = setup();
    const committed: Record<string, string> = {
      "source/initiatives/my-initiative/decisions/DEC-PROJ-0001-caching.md": "2026-03-01T10:00:00+02:00",
      "source/initiatives/my-initiative/evidence/EVID-PROJ-0001-bench.md": "2026-01-15T10:00:00Z",
    };
    const engine = createEngine({
      root: ws.root,
      config: presetConfig(),
      lastChanged: rel => committed[rel],
      uncommitted: rel => rel.includes("/questions/"),
    });
    const t = text(await listDocumentsTool(engine).handler({ changed_since: "2026-02-01" }));
    expect(t).toContain("Found 2 documents.");
    expect(t).toContain("DEC-PROJ-0001");
    expect(t).toContain("Q-PROJ-0001");
  });
});

describe("list_documents waiting filter", () => {
  it("lists only the documents with waits_on, and shows the condition", async () => {
    ws = setup();
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0002-depot.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0002",
        title: "Build the depot",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-04",
        waits_on: "The council approves the land purchase",
      },
      "# Build the depot",
    );
    ws.reset();
    const t = text(await listDocumentsTool(ws.engine).handler({ waiting: true }));
    expect(t).toContain("Found 1 documents.");
    expect(t).toContain(
      "**DEC-PROJ-0002** (decision, accepted) — Build the depot\n  Waits on: The council approves the land purchase",
    );
    expect(text(await listDocumentsTool(ws.engine).handler({ waiting: false }))).not.toContain("DEC-PROJ-0002");
  });
});

describe("scaffold_document for a named type", () => {
  it("previews a plan from its name", async () => {
    ws = setup();
    const t = text(
      await scaffoldDocumentTool(ws.engine).handler({
        type: "plan",
        name: "roadmap",
        initiative: "my-initiative",
        title: "Roadmap",
      }),
    );
    expect(t).toContain("PLAN-ROADMAP");
    expect(t).toContain("roadmap.md");
  });
});
