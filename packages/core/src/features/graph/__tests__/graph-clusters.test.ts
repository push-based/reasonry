import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { graphCore } from "../query.js";
import { GRAPH_SCHEMA_VERSION } from "../version.js";
import type { GraphFile } from "../../../kernel/types.js";
import { createEngine } from "../../../kernel/engine.js";
import { presetConfig } from "@wikiphant/test-utils";

// Covers the graphology-backed commodity commands added in Q-KI-0014:
// clusters (Louvain), components (connected components), centrality (PageRank),
// and path (shortest path). Same in-memory GraphFile + temp graphPath pattern.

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

const related = (a: string, b: string) => ({ source: a, target: b, type: "related" });
const clique = (ns: string[]) => ns.flatMap((a, i) => ns.slice(i + 1).map(b => related(a, b)));

// ── clusters (Louvain) + components ──────────────────────────────────────────

describe("graphCore clusters (Louvain) and components", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-clusters-"));
    // Two 4-cliques (X*, Y*) joined by a single bridge edge: two clear communities
    // that are nonetheless one connected component.
    const nodes = Object.fromEntries(["X1", "X2", "X3", "X4", "Y1", "Y2", "Y3", "Y4"].map(id => [id, node(id)]));
    const edges = [...clique(["X1", "X2", "X3", "X4"]), ...clique(["Y1", "Y2", "Y3", "Y4"]), related("X1", "Y1")];
    graphPath = writeGraph(dir, nodes, edges);
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("finds ≥2 communities where connected components sees one blob", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "clusters", { graphPath });
    if (!("clusters" in result)) throw new Error("expected clusters result");
    expect(result.algorithm).toBe("louvain");
    expect(result.resolution).toBe(1);
    expect(result.clusters.length).toBeGreaterThanOrEqual(2);
    expect(result.modularity).toBeGreaterThan(0.3);
    expect(result.trustworthy).toBe(true);
    // total membership across communities is the 8 source nodes
    expect(result.clusters.reduce((n, c) => n + c.size, 0)).toBe(8);

    // components collapses the same graph into a single component of 8
    const comp = await graphCore(createEngine({ root: dir, config: presetConfig() }), "components", { graphPath });
    if (!("components" in comp)) throw new Error("expected components result");
    expect(comp.components).toHaveLength(1);
    expect(comp.components[0].size).toBe(8);
  });

  it("is deterministic across runs (pinned seed)", async () => {
    const a = await graphCore(createEngine({ root: dir, config: presetConfig() }), "clusters", { graphPath });
    const b = await graphCore(createEngine({ root: dir, config: presetConfig() }), "clusters", { graphPath });
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
  });

  it("flags a structureless graph as not trustworthy", async () => {
    // A single 5-clique has no community structure → modularity ~0.
    const d2 = mkdtempSync(join(tmpdir(), "graph-clusters-flat-"));
    const gp = writeGraph(
      d2,
      Object.fromEntries(["K1", "K2", "K3", "K4", "K5"].map(id => [id, node(id)])),
      clique(["K1", "K2", "K3", "K4", "K5"]),
    );
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "clusters", { graphPath: gp });
    if (!("clusters" in result)) throw new Error("expected clusters result");
    expect(result.modularity).toBeLessThan(0.3);
    expect(result.trustworthy).toBe(false);
    rmSync(d2, { recursive: true, force: true });
  });

  it("excludes the wiki layer from clustering", async () => {
    const d2 = mkdtempSync(join(tmpdir(), "graph-clusters-wiki-"));
    const gp = writeGraph(
      d2,
      Object.fromEntries([...["X1", "X2", "X3"].map(id => [id, node(id)]), ["W", node("W", { doc_type: "wiki" })]]),
      [...clique(["X1", "X2", "X3"]), { source: "W", target: "X1", type: "sources" }],
    );
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "clusters", { graphPath: gp });
    if (!("clusters" in result)) throw new Error("expected clusters result");
    const members = result.clusters.flatMap(c => c.nodes.map(n => n.id));
    expect(members).not.toContain("W");
    rmSync(d2, { recursive: true, force: true });
  });
});

// ── centrality (PageRank) ────────────────────────────────────────────────────

describe("graphCore centrality", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-centrality-"));
    // Star: H is linked by four leaves → the keystone node.
    graphPath = writeGraph(dir, Object.fromEntries(["H", "L1", "L2", "L3", "L4"].map(id => [id, node(id)])), [
      related("L1", "H"),
      related("L2", "H"),
      related("L3", "H"),
      related("L4", "H"),
    ]);
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("ranks the hub highest and returns scores in descending order", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "centrality", { graphPath });
    if (!("ranked" in result)) throw new Error("expected centrality result");
    expect(result.algorithm).toBe("pagerank");
    expect(result.ranked[0].id).toBe("H");
    for (let i = 1; i < result.ranked.length; i++) {
      expect(result.ranked[i - 1].score).toBeGreaterThanOrEqual(result.ranked[i].score);
    }
  });
});

// ── path (shortest path) ─────────────────────────────────────────────────────

describe("graphCore path", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-path-"));
    // Chain P1-P2-P3-P4, plus an isolated node ISO.
    graphPath = writeGraph(dir, Object.fromEntries(["P1", "P2", "P3", "P4", "ISO"].map(id => [id, node(id)])), [
      related("P1", "P2"),
      related("P2", "P3"),
      related("P3", "P4"),
    ]);
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("returns the shortest path between two docs", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "path", {
      graphPath,
      id: "P1",
      target: "P4",
    });
    if (!("path" in result)) throw new Error("expected path result");
    expect(result.from).toBe("P1");
    expect(result.to).toBe("P4");
    expect(result.path?.map(n => n.id)).toEqual(["P1", "P2", "P3", "P4"]);
    expect(result.length).toBe(3);
  });

  it("returns null when no path exists", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "path", {
      graphPath,
      id: "P1",
      target: "ISO",
    });
    if (!("path" in result)) throw new Error("expected path result");
    expect(result.path).toBeNull();
    expect(result.length).toBeNull();
  });

  it("requires a target", async () => {
    await expect(
      graphCore(createEngine({ root: dir, config: presetConfig() }), "path", { graphPath, id: "P1" }),
    ).rejects.toThrow('"target" is required');
  });
});
