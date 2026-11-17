import { describe, it, expect, afterEach } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { auditValuesTool } from "../audit-values.js";
import { findReferencesTool } from "../find-references.js";
import { queryGraphTool } from "../query-graph.js";
import { rebuildGraphTool } from "../rebuild-graph.js";
import { transitionStatusTool } from "../transition-status.js";
import type { ToolResult } from "../../tool-types.js";

// These handlers are the ones NOT already exercised by tools.test.ts. Each is a
// thin wrapper over an engine core and returns { content:[{type:"text",text}], isError? }.
// We drive them directly with a plain args object, passing every option we rely on
// explicitly rather than trusting a zod default.

let ws: TempWorkspace;
afterEach(() => ws?.cleanup());

/** Join every text block of a tool result. */
function text(r: ToolResult): string {
  return r.content.map(c => c.text).join("\n");
}

// A shared read-only fixture: one initiative with a linked decision→evidence document pair, a
// stand-alone draft open question, and a namespaced charter. Bodies deliberately omit
// document IDs so reference detection is driven only by frontmatter links.
function setup(): TempWorkspace {
  const w = new TempWorkspace();
  w.addInitiative("my-initiative", {
    prefix: "PROJ",
    tags: ["topic/performance", "kind/decision"],
    recommends: ["summary"],
  });

  // Decision cites the evidence via the flat frontmatter `links` array → edge decision → evidence document.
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
      links: ["EVID-PROJ-0001"],
    },
    "Decision body without any embedded identifiers.",
  );

  w.writeSource(
    "my-initiative/questions/Q-PROJ-0001-async.md",
    {
      doc_type: "question",
      id: "Q-PROJ-0001",
      title: "Propose async pipeline",
      summary: "Proposal for an async processing pipeline.",
      status: "draft",
      initiative: "my-initiative",
      tags: ["kind/decision"],
      date: "2026-01-02",
      links: [],
    },
    "Proposal body without any embedded identifiers.",
  );

  w.writeSource(
    "my-initiative/evidence/EVID-PROJ-0001-bench.md",
    {
      doc_type: "evidence",
      id: "EVID-PROJ-0001",
      title: "Performance benchmark results",
      summary: "Benchmarks show 2x throughput improvement.",
      status: "accepted",
      initiative: "my-initiative",
      tags: ["topic/performance"],
      owners: ["Team Alpha"],
      reviewers: ["Team Gamma"],
      date: "2026-01-03",
      links: [],
    },
    "Evidence body without any embedded identifiers.",
  );

  // Charter — a per-initiative doc; its store/graph id is namespaced (my-initiative/CHARTER)
  // but its frontmatter id (used by the reference engine) is the bare "CHARTER".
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
    "Charter body without any embedded identifiers.",
  );

  // Pick up freshly written files (30s document cache + search index).
  w.reset();
  return w;
}

// ── audit_values ─────────────────────────────────────────────────────────────

describe("audit_values tool", () => {
  it("counts unique values per field across the whole corpus", async () => {
    ws = setup();
    const r = await auditValuesTool(ws.engine).handler({ fields: ["status", "doc_type", "tags"] });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("# Audit Values (4 documents)");

    // status: accepted appears on the decision + evidence document, draft on the open question, active on the charter.
    expect(t).toContain("## status");
    expect(t).toContain("- accepted: 2");
    expect(t).toContain("- draft: 1");
    expect(t).toContain("- active: 1");

    // doc_type: one of each.
    expect(t).toContain("## doc_type");
    expect(t).toContain("- decision: 1");
    expect(t).toContain("- question: 1");
    expect(t).toContain("- evidence: 1");
    expect(t).toContain("- charter: 1");

    // tags: array values are flattened and counted individually.
    expect(t).toContain("## tags");
    expect(t).toContain("- topic/performance: 2");
    expect(t).toContain("- kind/decision: 1");
  });

  it("narrows the corpus with the doc_type filter", async () => {
    ws = setup();
    const r = await auditValuesTool(ws.engine).handler({ fields: ["status"], doc_type: "decision" });

    const t = text(r);
    // Only the single decision survives the filter.
    expect(t).toContain("# Audit Values (1 documents)");
    expect(t).toContain("- accepted: 1");
    expect(t).not.toContain("- draft: 1");
  });

  it("narrows the corpus with the initiative filter", async () => {
    ws = setup();
    const present = await auditValuesTool(ws.engine).handler({ fields: ["doc_type"], initiative: "my-initiative" });
    expect(text(present)).toContain("# Audit Values (4 documents)");

    const absent = await auditValuesTool(ws.engine).handler({ fields: ["doc_type"], initiative: "ghost" });
    const t = text(absent);
    // No docs match → zero-doc header and a "(no values found)" section.
    expect(t).toContain("# Audit Values (0 documents)");
    expect(t).toContain("## doc_type\n(no values found)");
  });

  it("reports a field that never appears as having no values", async () => {
    ws = setup();
    const r = await auditValuesTool(ws.engine).handler({ fields: ["nonexistent_field"] });

    const t = text(r);
    expect(t).toContain("# Audit Values (4 documents)");
    expect(t).toContain("## nonexistent_field\n(no values found)");
  });
});

// ── find_references ────────────────────────────────────────────────────────────

describe("find_references tool", () => {
  it("finds the incoming frontmatter reference to an id", async () => {
    ws = setup();
    // The decision points at the evidence via the flat `links` array.
    const r = await findReferencesTool(ws.engine).handler({ id: "EVID-PROJ-0001", orphans: false });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("Found 1 references to EVID-PROJ-0001:");
    expect(t).toContain("**DEC-PROJ-0001** references EVID-PROJ-0001");
    // The rendered "via" segment uses the ref TYPE (frontmatter/inline), not the link field.
    expect(t).toContain("via frontmatter");
  });

  it("returns a no-references message for an id nothing points at", async () => {
    ws = setup();
    // The open question is linked from nowhere and its body omits its own id.
    const r = await findReferencesTool(ws.engine).handler({ id: "Q-PROJ-0001", orphans: false });

    expect(r.isError).toBeFalsy();
    expect(text(r)).toBe("No references found for Q-PROJ-0001.");
  });

  it("lists orphan documents when orphans=true", async () => {
    ws = setup();
    const r = await findReferencesTool(ws.engine).handler({ orphans: true });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    // Only the evidence document has an incoming reference (from the decision); the other three are orphans.
    expect(t).toContain("Found 3 orphan documents:");
    expect(t).toContain("**DEC-PROJ-0001** (accepted)");
    expect(t).toContain("**Q-PROJ-0001** (draft)");
    expect(t).toContain("**CHARTER** (active)");
    expect(t).not.toContain("**EVID-PROJ-0001**");
  });

  it("errors when neither id nor orphans is supplied", async () => {
    ws = setup();
    const r = await findReferencesTool(ws.engine).handler({ orphans: false });

    expect(r.isError).toBe(true);
    expect(text(r)).toBe("Either 'id' or 'orphans: true' is required.");
  });
});

// ── rebuild_graph ──────────────────────────────────────────────────────────────

describe("rebuild_graph tool", () => {
  it("writes graph.json and reports node/edge counts matching the file", async () => {
    ws = setup();
    const r = await rebuildGraphTool(ws.engine).handler({});

    expect(r.isError).toBeFalsy();
    const t = text(r);
    const m = t.match(/✅ Graph rebuilt: (\d+) nodes, (\d+) edges\./);
    expect(m).not.toBeNull();

    // graph.json is written to cwd (the temp workspace root).
    const graphPath = join(ws.root, "graph.json");
    expect(existsSync(graphPath)).toBe(true);

    const graph = JSON.parse(readFileSync(graphPath, "utf-8"));
    const reportedNodes = Number(m![1]);
    const reportedEdges = Number(m![2]);
    // The reported counts come straight from the written file's meta.
    expect(reportedNodes).toBe(graph.meta.node_count);
    expect(reportedEdges).toBe(graph.meta.edge_count);
    // 4 source docs → 4 nodes; the decision→evidence document `evidence` link is the only edge.
    expect(reportedNodes).toBe(4);
    expect(reportedEdges).toBe(1);
    expect(graph.nodes["DEC-PROJ-0001"]).toBeDefined();
    // Charter ids are namespaced with the initiative slug in the graph.
    expect(graph.nodes["my-initiative/CHARTER"]).toBeDefined();
  });
});

// ── query_graph ────────────────────────────────────────────────────────────────

describe("query_graph tool", () => {
  it("gives supersedes, the edge type the graph holds, as an edgeType example", () => {
    ws = setup();
    const tool = queryGraphTool(ws.engine);
    for (const description of [tool.description, z.globalRegistry.get(tool.schema.edgeType)?.description]) {
      expect(description).toContain("e.g. supersedes,");
      // `succeeded_by` is the frontmatter field, not an edge type: it matches no edge.
      expect(description).not.toContain("succeeded_by");
    }
  });

  it("errors when the graph has not been built yet", async () => {
    ws = setup();
    // No rebuild_graph call → graph.json is absent.
    const r = await queryGraphTool(ws.engine).handler({ command: "orphans" });

    expect(r.isError).toBe(true);
    const t = text(r);
    expect(t).toContain("Graph query error:");
    expect(t).toContain("graph.json not found");
  });

  it("returns ancestors (what a doc builds on) as structured JSON", async () => {
    ws = setup();
    await rebuildGraphTool(ws.engine).handler({});
    const r = await queryGraphTool(ws.engine).handler({ command: "ancestors", id: "DEC-PROJ-0001" });

    expect(r.isError).toBeFalsy();
    const result = JSON.parse(text(r));
    expect(result.command).toBe("ancestors");
    // Forward edge decision → evidence document: the evidence is the decision's ancestor.
    expect(result.nodes.map((n: { id: string }) => n.id)).toEqual(["EVID-PROJ-0001"]);
    expect(result.nodes[0]).toMatchObject({ doc_type: "evidence", status: "accepted" });
  });

  it("returns descendants (what builds on a doc)", async () => {
    ws = setup();
    await rebuildGraphTool(ws.engine).handler({});
    const r = await queryGraphTool(ws.engine).handler({ command: "descendants", id: "EVID-PROJ-0001" });

    expect(r.isError).toBeFalsy();
    const result = JSON.parse(text(r));
    expect(result.command).toBe("descendants");
    // Reverse edge evidence document ← decision: the decision builds on the evidence.
    expect(result.nodes.map((n: { id: string }) => n.id)).toEqual(["DEC-PROJ-0001"]);
  });

  it("reports freshness for the status command", async () => {
    ws = setup();
    await rebuildGraphTool(ws.engine).handler({});
    const r = await queryGraphTool(ws.engine).handler({ command: "status" });

    expect(r.isError).toBeFalsy();
    const result = JSON.parse(text(r));
    expect(result.command).toBe("status");
    // Nothing changed since the rebuild → the graph is fresh.
    expect(result.fresh).toBe(true);
    expect(typeof result.builtAt).toBe("string");
    expect(result.changedFiles).toEqual([]);
  });

  it("errors when a required node id is missing from the graph", async () => {
    ws = setup();
    await rebuildGraphTool(ws.engine).handler({});
    const r = await queryGraphTool(ws.engine).handler({ command: "ancestors", id: "DEC-PROJ-9999" });

    expect(r.isError).toBe(true);
    expect(text(r)).toContain("Node DEC-PROJ-9999 not found in graph");
  });
});

// ── transition_status ──────────────────────────────────────────────────────────

/** An initiative holding a single draft decision ready to be transitioned. */
function setupDraftDecision(): TempWorkspace {
  const w = new TempWorkspace();
  w.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/performance"] });
  w.writeSource(
    "my-initiative/decisions/DEC-PROJ-0001-caching.md",
    {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "Adopt caching layer",
      summary: "We adopt a caching layer.",
      status: "draft",
      initiative: "my-initiative",
      tags: ["topic/performance"],
      owners: ["Team Alpha"],
      reviewers: ["Team Beta"],
      date: "2026-01-01",
      links: [],
    },
    "# DEC-PROJ-0001: Adopt caching layer\n\nDraft decision.",
  );
  w.reset();
  return w;
}

describe("transition_status tool", () => {
  it("dry-runs by default: previews the frontmatter change without touching disk", async () => {
    ws = setupDraftDecision();
    const path = join(ws.sourceRoot, "my-initiative/decisions/DEC-PROJ-0001-caching.md");
    const before = readFileSync(path, "utf-8");

    const r = await transitionStatusTool(ws.engine).handler({ id: "DEC-PROJ-0001", to_status: "accepted" });

    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("🔍 Preview (dry run)");
    expect(t).toContain("**DEC-PROJ-0001:** draft → accepted");
    expect(t).toContain("Update frontmatter: status → accepted");
    // The status lives in the frontmatter only: no move is planned.
    expect(t).not.toContain("Move:");
    expect(readFileSync(path, "utf-8")).toBe(before);
  });

  it("rewrites the status in place when execute=true", async () => {
    ws = setupDraftDecision();
    const path = join(ws.sourceRoot, "my-initiative/decisions/DEC-PROJ-0001-caching.md");

    const r = await transitionStatusTool(ws.engine).handler({
      id: "DEC-PROJ-0001",
      to_status: "accepted",
      execute: true,
    });

    expect(r.isError).toBeFalsy();
    expect(text(r)).toContain("✅ Executed");
    expect(readFileSync(path, "utf-8")).toContain("status: accepted");
  });

  it("errors on an unknown document id", async () => {
    ws = setupDraftDecision();
    const r = await transitionStatusTool(ws.engine).handler({ id: "DEC-PROJ-9999", to_status: "accepted" });

    expect(r.isError).toBe(true);
    const t = text(r);
    expect(t).toContain("Transition error:");
    expect(t).toContain("Document not found: DEC-PROJ-9999");
  });

  it("errors on an out-of-vocabulary target status", async () => {
    ws = setupDraftDecision();
    const r = await transitionStatusTool(ws.engine).handler({ id: "DEC-PROJ-0001", to_status: "nonsense" });

    expect(r.isError).toBe(true);
    const t = text(r);
    expect(t).toContain("Transition error:");
    expect(t).toContain('Invalid to_status "nonsense"');
  });

  it("errors when transitioning to superseded without succeeded_by", async () => {
    ws = setupDraftDecision();
    const r = await transitionStatusTool(ws.engine).handler({ id: "DEC-PROJ-0001", to_status: "superseded" });

    expect(r.isError).toBe(true);
    const t = text(r);
    expect(t).toContain("Transition error:");
    expect(t).toContain("Superseding needs succeeded_by");
  });
});
