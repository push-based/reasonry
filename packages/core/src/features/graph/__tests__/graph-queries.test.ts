import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { graphCore } from "../query.js";
import { GRAPH_SCHEMA_VERSION } from "../version.js";
import type { GraphFile } from "../../../kernel/types.js";
import { createEngine } from "../../../kernel/engine.js";
import { presetConfig } from "@push-based/wikiphant-test-utils";

// Covers the graphCore analysis commands NOT exercised by graph.test.ts:
// orphans, coverage, blocked, gating. (status lives in graph-freshness.test.ts.)
// Follows the same in-memory GraphFile + temp graphPath pattern.

function node(id: string, overrides: Partial<GraphFile["nodes"][string]> = {}) {
  return { id, doc_type: "decision", title: `Title ${id}`, status: "accepted", path: `${id}.md`, ...overrides };
}

function writeGraph(dir: string, nodes: GraphFile["nodes"], edges: GraphFile["edges"]): string {
  const graphPath = join(dir, "graph.json");
  const graph: GraphFile = {
    meta: {
      schema_version: GRAPH_SCHEMA_VERSION,
      built_at: "2026-01-01T00:00:00.000Z",
      node_count: Object.keys(nodes).length,
      edge_count: edges.length,
      scanned_dirs: [],
      source_hash: "x",
    },
    nodes,
    edges,
  };
  writeFileSync(graphPath, JSON.stringify(graph));
  return graphPath;
}

function ids(result: Awaited<ReturnType<typeof graphCore>>): string[] {
  if (!("nodes" in result)) throw new Error("expected nodes result");
  return result.nodes.map(n => n.id).sort();
}

// ── the `derived` flag's two exclusion sites ─────────────────────────────────

// `derived` reads like a provenance label but doubles as an exclusion switch, and the two sites
// that honour it do NOT behave the same way (see GraphEdge.derived in lib/types.ts):
//
//   buildAdjacency        — excludes derived edges, but an explicit `edgeType` bypasses the check
//   buildSourceGraphology — excludes them unconditionally; it takes no `edgeType` at all
//
// These pin that asymmetry so it cannot be "unified" by accident. If someone makes both sites
// consistent, one of these fails and they have to choose the semantics deliberately.
describe("graphCore — derived edges are excluded, asymmetrically", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-derived-"));
    // A -> B authored; B -> C synthesized. C is reachable from B ONLY via the derived edge.
    graphPath = writeGraph(dir, { A: node("A"), B: node("B"), C: node("C", { status: "proposed" }) }, [
      { source: "A", target: "B", type: "related" },
      { source: "B", target: "C", type: "blocked_by", derived: true },
    ]);
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("hides a derived edge from traversal by default", async () => {
    expect(
      ids(await graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", { graphPath, id: "B" })),
    ).toEqual([]);
  });

  it("reveals it when the caller names the edge type (buildAdjacency's escape hatch)", async () => {
    // Naming a type bypasses the derived check entirely — this is what makes
    // impact/ancestors usable for the synthesized blocked_by class.
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", {
          graphPath,
          id: "B",
          edgeType: "blocked_by",
        }),
      ),
    ).toEqual(["C"]);
  });

  it("still finds no path over a derived edge — buildSourceGraphology has no escape hatch", async () => {
    // The edge exists in graph.json and ancestors can be made to see it, yet `path` cannot:
    // "no path" here means "no AUTHORED path", not "these documents are unconnected".
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "path", {
      graphPath,
      id: "B",
      target: "C",
    });
    if (!("from" in result)) throw new Error("expected path result");
    expect(result.length).toBeNull();
    expect(result.path).toBeNull();
  });

  it("is still consumed by `blocked`, which reads graph.edges directly", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "blocked", { graphPath });
    // `in` narrowing, not `command !==`: the union's first member is typed `command: string`,
    // so a literal comparison cannot eliminate it. Matches the pattern used elsewhere here.
    if (!("blocked" in result)) throw new Error("expected blocked result");
    expect(result.blocked.map(b => b.id)).toEqual(["B"]);
  });
});

// ── orphans ──────────────────────────────────────────────────────────────────

describe("graphCore orphans", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-orphans-"));
    // A -> B -> C (authored `related` edges). ISO has no edges at all.
    // A derived blocked_by edge points at A; buildAdjacency drops derived edges
    // when no edgeType is given, so it must NOT rescue A from orphan status.
    graphPath = writeGraph(
      dir,
      {
        A: node("A", { initiative: "ini-1" }),
        B: node("B", { initiative: "ini-1" }),
        C: node("C", { initiative: "ini-1" }),
        ISO: node("ISO", { initiative: "ini-2" }),
      },
      [
        { source: "A", target: "B", type: "related" },
        { source: "B", target: "C", type: "related" },
        { source: "C", target: "A", type: "blocked_by", derived: true },
      ],
    );
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("flags nodes with no inbound edges (unreferenced)", async () => {
    // B and C each have an inbound authored edge; A and ISO do not.
    // By design, orphan = "nothing links TO this doc" (unreferenced), so it inspects
    // only inbound adjacency: A is an orphan even though it has an outbound edge
    // (A -> B), because nothing references A. ISO has no edges at all.
    expect(ids(await graphCore(createEngine({ root: dir, config: presetConfig() }), "orphans", { graphPath }))).toEqual(
      ["A", "ISO"],
    );
  });

  it("ignores derived edges when deciding inbound connectivity", async () => {
    // The only edge targeting A is a derived blocked_by edge; A stays an orphan,
    // proving derived edges are excluded from the default adjacency.
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "orphans", { graphPath });
    expect(ids(result)).toContain("A");
  });

  it("returns nodeToResult-shaped entries with an isolated flag", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "orphans", { graphPath });
    if (!("nodes" in result)) throw new Error("expected nodes result");
    // ISO has no edges at all → fully isolated; A has an outbound edge (A -> B) →
    // a connected leaf that merely lacks backlinks, so isolated is false.
    const iso = result.nodes.find(n => n.id === "ISO");
    expect(iso).toEqual({
      id: "ISO",
      title: "Title ISO",
      doc_type: "decision",
      status: "accepted",
      path: "ISO.md",
      isolated: true,
    });
    expect(result.nodes.find(n => n.id === "A")?.isolated).toBe(false);
    expect(result.command).toBe("orphans");
  });

  it("applies the initiative filter", async () => {
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "orphans", {
          graphPath,
          initiative: "ini-1",
        }),
      ),
    ).toEqual(["A"]);
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "orphans", {
          graphPath,
          initiative: "ini-2",
        }),
      ),
    ).toEqual(["ISO"]);
  });

  it("excludes the wiki layer", async () => {
    // W (wiki) only emits an outbound `sources` edge and has no inbound edges, so
    // the old inbound-only rule would flag it; it must be excluded as wiki. A is
    // referenced by W so it is not an orphan; ORPH has no edges at all.
    const d2 = mkdtempSync(join(tmpdir(), "graph-orphans-wiki-"));
    const gp = writeGraph(d2, { A: node("A"), ORPH: node("ORPH"), W: node("W", { doc_type: "wiki" }) }, [
      { source: "W", target: "A", type: "sources" },
    ]);
    expect(
      ids(await graphCore(createEngine({ root: dir, config: presetConfig() }), "orphans", { graphPath: gp })),
    ).toEqual(["ORPH"]);
    rmSync(d2, { recursive: true, force: true });
  });
});

// ── coverage ─────────────────────────────────────────────────────────────────

describe("graphCore coverage", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-coverage-"));
    // W is a wiki node whose `sources` edges cover A and E.
    // B (ini-1) and D (ini-2) are accepted but have no wiki node → uncovered.
    // C is a draft → never counts, covered or not. E (ini-3) is covered.
    graphPath = writeGraph(
      dir,
      {
        "wiki/guide": node("wiki/guide", {
          doc_type: "wiki",
          status: undefined,
          title: "Guide",
          path: "wiki/guide.md",
        }),
        A: node("A", { initiative: "ini-1", status: "accepted" }),
        B: node("B", { initiative: "ini-1", status: "accepted" }),
        C: node("C", { initiative: "ini-1", status: "draft" }),
        D: node("D", { initiative: "ini-2", status: "accepted" }),
        E: node("E", { initiative: "ini-3", status: "accepted" }),
      },
      [
        { source: "wiki/guide", target: "A", type: "sources" },
        { source: "wiki/guide", target: "E", type: "sources" },
      ],
    );
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("returns accepted, non-wiki docs with no wiki node pointing at them", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "coverage", { graphPath });
    expect(ids(result)).toEqual(["B", "D"]);
    // A and E are covered; C is a draft; the wiki node itself is excluded.
    expect(ids(result)).not.toContain("A");
    expect(ids(result)).not.toContain("C");
    expect(ids(result)).not.toContain("wiki/guide");
  });

  it("applies the initiative filter", async () => {
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "coverage", {
          graphPath,
          initiative: "ini-1",
        }),
      ),
    ).toEqual(["B"]);
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "coverage", {
          graphPath,
          initiative: "ini-2",
        }),
      ),
    ).toEqual(["D"]);
  });

  it("returns empty when every accepted doc in an initiative is covered", async () => {
    // ini-3's only doc (E) is a wiki source target.
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "coverage", {
          graphPath,
          initiative: "ini-3",
        }),
      ),
    ).toEqual([]);
  });
});

// ── blocked & gating (shared blocked_by fixture) ──────────────────────────────

describe("graphCore blocked and gating", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-blocked-"));
    // Two not-yet-accepted decisions gate in-progress work:
    //   D1 (draft) gates R1 and R2; D2 (proposed) gates R1.
    // R1 is ini-1, R2 is ini-2 (used to exercise the initiative filter, which
    // filters on the BLOCKED doc's initiative).
    graphPath = writeGraph(
      dir,
      {
        R1: node("R1", { doc_type: "report", status: "open", initiative: "ini-1", title: "Report One" }),
        R2: node("R2", { doc_type: "question", status: "draft", initiative: "ini-2", title: "Open question Two" }),
        D1: node("D1", { doc_type: "decision", status: "draft", initiative: "ini-1", title: "Draft One" }),
        D2: node("D2", { doc_type: "decision", status: "proposed", initiative: "ini-1", title: "Proposed Two" }),
      },
      [
        { source: "R1", target: "D1", type: "blocked_by", derived: true },
        { source: "R1", target: "D2", type: "blocked_by", derived: true },
        { source: "R2", target: "D1", type: "blocked_by", derived: true },
      ],
    );
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("blocked groups gating decisions by the blocked doc", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "blocked", { graphPath });
    if (!("blocked" in result)) throw new Error("expected blocked result");
    expect(result.command).toBe("blocked");
    expect(result.blocked.map(b => b.id).sort()).toEqual(["R1", "R2"]);

    const r1 = result.blocked.find(b => b.id === "R1")!;
    expect(r1).toMatchObject({ id: "R1", title: "Report One", status: "open", doc_type: "report" });
    expect(r1.gated_by).toEqual([
      { id: "D1", title: "Draft One", status: "draft" },
      { id: "D2", title: "Proposed Two", status: "proposed" },
    ]);

    const r2 = result.blocked.find(b => b.id === "R2")!;
    expect(r2.gated_by).toEqual([{ id: "D1", title: "Draft One", status: "draft" }]);
  });

  it("blocked applies the initiative filter to the blocked doc", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "blocked", {
      graphPath,
      initiative: "ini-1",
    });
    if (!("blocked" in result)) throw new Error("expected blocked result");
    // R2 is ini-2, so it drops out entirely.
    expect(result.blocked.map(b => b.id)).toEqual(["R1"]);
    expect(result.blocked[0].gated_by.map(g => g.id)).toEqual(["D1", "D2"]);
  });

  it("gating rolls up by the gating decision and sorts by fan-out", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "gating", { graphPath });
    if (!("gating" in result)) throw new Error("expected gating result");
    expect(result.command).toBe("gating");
    // D1 blocks 2 docs, D2 blocks 1 → D1 sorts first.
    expect(result.gating.map(g => g.id)).toEqual(["D1", "D2"]);

    expect(result.gating[0]).toMatchObject({ id: "D1", title: "Draft One", status: "draft", blocks_count: 2 });
    expect(result.gating[0].blocks.sort()).toEqual(["R1", "R2"]);
    expect(result.gating[1]).toMatchObject({ id: "D2", blocks_count: 1 });
    expect(result.gating[1].blocks).toEqual(["R1"]);
  });

  it("gating filters by the blocked doc's initiative before counting", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "gating", {
      graphPath,
      initiative: "ini-1",
    });
    if (!("gating" in result)) throw new Error("expected gating result");
    // R2 (ini-2) is excluded, so D1 now only blocks R1: both decisions fan out to 1.
    expect(result.gating.map(g => g.id).sort()).toEqual(["D1", "D2"]);
    for (const g of result.gating) {
      expect(g.blocks_count).toBe(1);
      expect(g.blocks).toEqual(["R1"]);
    }
  });
});

// ── empty results ─────────────────────────────────────────────────────────────

describe("graphCore blocked and gating with no blocked_by edges", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-empty-"));
    // Nodes with only a plain `related` edge — nothing is blocked.
    graphPath = writeGraph(dir, { A: node("A"), B: node("B") }, [{ source: "A", target: "B", type: "related" }]);
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("blocked returns an empty list", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "blocked", { graphPath });
    expect(result).toEqual({ command: "blocked", blocked: [] });
  });

  it("gating returns an empty list", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "gating", { graphPath });
    expect(result).toEqual({ command: "gating", gating: [] });
  });
});
