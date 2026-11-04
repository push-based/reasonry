/**
 * Characterization tests for the graph feature.
 *
 * These pin behaviour that EXISTS TODAY but that no other test file asserts, chosen
 * for one property: a third-party library swap would change it silently. The planned
 * swaps (tinyglobby for the fs walkers, remark/mdast for the markdown readers, the
 * `yaml` package for the frontmatter splicer, graphology-traversal for the hand-rolled
 * BFS) all preserve node/edge COUNTS while quietly changing ORDER, ORIENTATION, tie
 * breaks, float output, or which inputs are silently dropped. Every assertion below is
 * on a concrete value — an exact diagram string, an exact traversal order, an exact
 * score, an exact error message — so drift surfaces as a readable diff.
 *
 * What the sibling files already cover, and this one deliberately does not repeat:
 *   graph.test.ts          ancestors/descendants/impact + depth + initiative filter,
 *                          refined_by not re-flipped at query time, contradiction
 *                          dedupe, succeeded_by → supersedes, flat links, the
 *                          derived-blocked_by happy path, the schema-version guard.
 *   graph-queries.test.ts  the derived-edge exclusion asymmetry, orphans, coverage,
 *                          blocked/gating grouping and sorting.
 *   graph-clusters.test.ts clusters find sub-communities where components see a blob,
 *                          repeat-call determinism for clusters, PageRank hub first.
 *   graph-freshness.test.ts  status reports fresh right after a build.
 *
 * Every fixture is built inside a TempWorkspace. Nothing here reads a real initiative:
 * this repo ships source/ and wiki/ empty, and the local corpus is untracked.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createEngine } from "../../../kernel/engine.js";
import { readFileSync, writeFileSync, rmSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { TempWorkspace, presetConfig } from "@docs-mcp/test-utils";
import { graphCore, queryGraph } from "../query.js";
import { buildGraphCore, rebuildGraph } from "../build.js";
import { buildAdjacency } from "../traverse.js";
import { contradictions } from "../analyse.js";
import { deriveBlockedEdges, gatingDocs } from "../derive.js";
import { computeSourceHash, checkStatus, getGraphStatus, loadGraph } from "../store.js";
import { GRAPH_SCHEMA_VERSION } from "../version.js";
import type { GraphFile, GraphNode, GraphEdge } from "../../../kernel/types.js";

// One workspace for the whole file: it chdirs into an empty temp tree, so even a
// cwd-relative read cannot reach the repository's own (untracked) corpus.
let ws: TempWorkspace;

beforeAll(() => {
  ws = new TempWorkspace();
});

afterAll(() => {
  ws.cleanup();
});

function node(id: string, overrides: Partial<GraphNode> = {}): GraphNode {
  return { id, doc_type: "adr", title: `Title ${id}`, status: "accepted", path: `${id}.md`, ...overrides };
}

/** Write a graph.json fixture into the temp workspace and return its path. */
function writeGraph(name: string, nodes: GraphFile["nodes"], edges: GraphEdge[]): string {
  const path = join(ws.root, name);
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
  writeFileSync(path, JSON.stringify(graph));
  return path;
}

const rel = (source: string, target: string): GraphEdge => ({ source, target, type: "related" });
const nodesFrom = (ids: string[]) => Object.fromEntries(ids.map(id => [id, node(id)]));

async function diagram(opts: Parameters<typeof graphCore>[2]): Promise<string> {
  const result = await graphCore(ws.engine, "viz", opts);
  if (!("diagram" in result)) throw new Error("expected viz result");
  return result.diagram;
}

async function nodeIds(command: string, opts: Parameters<typeof graphCore>[2]): Promise<string[]> {
  const result = await graphCore(ws.engine, command, opts);
  if (!("nodes" in result)) throw new Error("expected nodes result");
  return result.nodes.map(n => n.id);
}

// ── viz: the whole rendering surface, uncovered until now ────────────────────

// A diagram is a string, so the only assertion worth making is the whole string.
// Node lines follow the STORED key order of graph.json (Object.keys), not sorted
// order — the fixture's keys are deliberately not alphabetical so a switch to a
// sorted or Map-backed node store shows up here.
describe("viz rendering", () => {
  let graphPath: string;

  beforeAll(() => {
    graphPath = writeGraph(
      "viz.json",
      {
        "RFC-0001": node("RFC-0001", { doc_type: "rfc", title: "Beta" }),
        "ADR-PROJ-0001": node("ADR-PROJ-0001", { title: "Alpha" }),
        "EVID-0001": node("EVID-0001", { doc_type: "evidence", title: "Gamma" }),
        "wiki/guides/one": node("wiki/guides/one", { doc_type: "wiki", title: "Guide" }),
        "my-initiative/PLAN-Q1": node("my-initiative/PLAN-Q1", { doc_type: "plan", title: "Plan" }),
        "MISC-1": node("MISC-1", { doc_type: "not-a-known-type", title: "Fallback" }),
      },
      [
        { source: "ADR-PROJ-0001", target: "RFC-0001", type: "resolves" },
        rel("ADR-PROJ-0001", "EVID-0001"),
        { source: "wiki/guides/one", target: "ADR-PROJ-0001", type: "sources" },
        rel("my-initiative/PLAN-Q1", "ADR-PROJ-0001"),
        rel("MISC-1", "EVID-0001"),
      ],
    );
  });

  it("renders the whole graph as Mermaid, one shape per doc_type", async () => {
    expect(await diagram({ graphPath })).toBe(
      [
        "flowchart LR",
        `  RFC-0001("RFC-0001\\nBeta")`,
        `  ADR-PROJ-0001["ADR-PROJ-0001\\nAlpha"]`,
        `  EVID-0001(["EVID-0001\\nGamma"])`,
        `  wiki_guides_one{{"wiki/guides/one\\nGuide"}}`,
        `  my-initiative_PLAN-Q1[/"my-initiative/PLAN-Q1\\nPlan"/]`,
        `  MISC-1["MISC-1\\nFallback"]`,
        "  ADR-PROJ-0001 -->|resolves| RFC-0001",
        "  ADR-PROJ-0001 -->|related| EVID-0001",
        "  wiki_guides_one -->|sources| ADR-PROJ-0001",
        "  my-initiative_PLAN-Q1 -->|related| ADR-PROJ-0001",
        "  MISC-1 -->|related| EVID-0001",
      ].join("\n"),
    );
  });

  it("renders the whole graph as DOT, one shape name per doc_type", async () => {
    expect(await diagram({ graphPath, vizFormat: "dot" })).toBe(
      [
        "digraph G {",
        "  rankdir=LR;",
        `  RFC_0001 [label="RFC-0001\\nBeta", shape=ellipse];`,
        `  ADR_PROJ_0001 [label="ADR-PROJ-0001\\nAlpha", shape=box];`,
        `  EVID_0001 [label="EVID-0001\\nGamma", shape=oval];`,
        `  wiki_guides_one [label="wiki/guides/one\\nGuide", shape=hexagon];`,
        `  my_initiative_PLAN_Q1 [label="my-initiative/PLAN-Q1\\nPlan", shape=parallelogram];`,
        `  MISC_1 [label="MISC-1\\nFallback", shape=box];`,
        `  ADR_PROJ_0001 -> RFC_0001 [label="resolves"];`,
        `  ADR_PROJ_0001 -> EVID_0001 [label="related"];`,
        `  wiki_guides_one -> ADR_PROJ_0001 [label="sources"];`,
        `  my_initiative_PLAN_Q1 -> ADR_PROJ_0001 [label="related"];`,
        `  MISC_1 -> EVID_0001 [label="related"];`,
        "}",
      ].join("\n"),
    );
  });

  it("sanitizes node ids differently per format — Mermaid keeps hyphens, DOT does not", async () => {
    // Two different character classes: mermaidShape strips [^a-zA-Z0-9_-] (hyphen
    // survives), dotShape's call site strips [^a-zA-Z0-9_] (hyphen becomes "_").
    // So the same document is `ADR-PROJ-0001` in one diagram and `ADR_PROJ_0001` in
    // the other. Anything that "unifies" the two regexes breaks one renderer.
    const mermaid = await diagram({ graphPath });
    const dot = await diagram({ graphPath, vizFormat: "dot" });
    expect(mermaid).toContain("ADR-PROJ-0001 -->|resolves| RFC-0001");
    expect(mermaid).not.toContain("ADR_PROJ_0001");
    expect(dot).toContain("ADR_PROJ_0001 -> RFC_0001");
    expect(dot).not.toContain("ADR-PROJ-0001 ->");
    // The `/` in a wiki or per-initiative id is illegal in both, so both collapse it.
    expect(mermaid).toContain("wiki_guides_one{{");
    expect(dot).toContain("wiki_guides_one [");
  });

  it("walks both directions from a node and defaults to depth 2", async () => {
    // Undirected walk: from the RFC it reaches the ADR that resolves it (reverse),
    // then that ADR's evidence (forward) and both docs that reference it (reverse).
    // MISC-1 sits at depth 3 and is excluded, and so is its edge — subEdges keeps an
    // edge only when BOTH endpoints made it into the neighbourhood.
    expect(await diagram({ graphPath, id: "RFC-0001" })).toBe(
      [
        "flowchart LR",
        `  RFC-0001("RFC-0001\\nBeta")`,
        `  ADR-PROJ-0001["ADR-PROJ-0001\\nAlpha"]`,
        `  EVID-0001(["EVID-0001\\nGamma"])`,
        `  wiki_guides_one{{"wiki/guides/one\\nGuide"}}`,
        `  my-initiative_PLAN-Q1[/"my-initiative/PLAN-Q1\\nPlan"/]`,
        "  ADR-PROJ-0001 -->|resolves| RFC-0001",
        "  ADR-PROJ-0001 -->|related| EVID-0001",
        "  wiki_guides_one -->|sources| ADR-PROJ-0001",
        "  my-initiative_PLAN-Q1 -->|related| ADR-PROJ-0001",
      ].join("\n"),
    );
  });

  // The BFS-discovery-order claim is pinned in the traversal describe below, on a
  // fixture whose discovery order differs from every other order. Here the neighbourhood
  // is two nodes wide, so this test pins only the depth cut.
  it("honours an explicit depth", async () => {
    expect(await diagram({ graphPath, id: "RFC-0001", depth: 1 })).toBe(
      [
        "flowchart LR",
        `  RFC-0001("RFC-0001\\nBeta")`,
        `  ADR-PROJ-0001["ADR-PROJ-0001\\nAlpha"]`,
        "  ADR-PROJ-0001 -->|resolves| RFC-0001",
      ].join("\n"),
    );
  });

  it("rejects an unknown focus id before rendering", async () => {
    await expect(graphCore(ws.engine, "viz", { graphPath, id: "NOPE" })).rejects.toThrow(
      "Node NOPE not found in graph",
    );
  });

  it("draws an edge to a dangling target but declares no shape for it", async () => {
    // The BFS runs over adjacency, which contains ids that have no node record, so a
    // dangling target enters the neighbourhood and survives the subEdges filter — but
    // the shape loop skips it (`if (!n) continue`). Mermaid then auto-creates an
    // unstyled node from the edge line alone.
    const gp = writeGraph("viz-dangling.json", { A: node("A") }, [rel("A", "GHOST-9999")]);
    expect(await diagram({ graphPath: gp, id: "A" })).toBe(
      ["flowchart LR", `  A["A\\nTitle A"]`, "  A -->|related| GHOST-9999"].join("\n"),
    );
  });

  // viz applies the derived-edge exclusion to node SELECTION and, now, to edge RENDERING
  // too, so the diagram no longer draws an edge every traversal command denies exists. The
  // `derived` contract table (GraphEdge.derived in kernel/types.ts) lists viz alongside
  // ancestors/descendants/impact as "excluded".
  it("excludes derived edges from the diagram, matching the traversal", async () => {
    const gp = writeGraph("viz-derived.json", { A: node("A"), B: node("B"), C: node("C", { status: "proposed" }) }, [
      rel("A", "B"),
      rel("B", "C"),
      { source: "A", target: "C", type: "blocked_by", derived: true },
    ]);
    // Traversal at depth 1 sees only the authored hop.
    expect(await nodeIds("ancestors", { graphPath: gp, id: "A", depth: 1 })).toEqual(["B"]);
    // C is still selected (reached via the authored B -> C), but the derived shortcut
    // A -> C is not drawn.
    expect(await diagram({ graphPath: gp, id: "A", depth: 2 })).toBe(
      [
        "flowchart LR",
        `  A["A\\nTitle A"]`,
        `  B["B\\nTitle B"]`,
        `  C["C\\nTitle C"]`,
        "  A -->|related| B",
        "  B -->|related| C",
      ].join("\n"),
    );
  });
});

// ── traversal: the properties a graphology-traversal swap would move ─────────

describe("hand-rolled BFS and adjacency", () => {
  it("returns nodes in BFS discovery order, not sorted order", async () => {
    // Every sibling test sorts the ids before asserting, so the order is currently
    // unpinned — yet callers render it as-is. Discovery order is driven by the edge
    // array order (adjacency lists are appended in edge order), so it is neither
    // alphabetical nor insertion order of `nodes`.
    const graphPath = writeGraph("bfs.json", nodesFrom(["ROOT", "Zeta", "Alpha", "Mid", "Deep"]), [
      rel("Zeta", "ROOT"),
      rel("Alpha", "ROOT"),
      rel("Mid", "ROOT"),
      rel("Deep", "Alpha"),
    ]);
    expect(await nodeIds("descendants", { graphPath, id: "ROOT" })).toEqual(["Zeta", "Alpha", "Mid", "Deep"]);
    // Depth-truncated: the frontier keeps its order, the third level is dropped.
    expect(await nodeIds("descendants", { graphPath, id: "ROOT", depth: 1 })).toEqual(["Zeta", "Alpha", "Mid"]);
    // The start node is removed from the visited set, never reported as its own result.
    expect(await nodeIds("descendants", { graphPath, id: "Deep" })).toEqual([]);
  });

  it("keeps one adjacency entry per edge, so parallel edges duplicate the neighbour", async () => {
    // A multigraph flattened into two arrays. A simple-graph library (graphology's
    // default) would collapse these to a single entry; BFS dedupes downstream so the
    // query result is unchanged, which is exactly why the difference would go unnoticed.
    const adj = buildAdjacency([rel("A", "B"), { source: "A", target: "B", type: "resolves" }]);
    expect([...adj.forward]).toEqual([["A", ["B", "B"]]]);
    expect([...adj.reverse]).toEqual([["B", ["A", "A"]]]);
  });

  it("edgeType narrows adjacency to exactly one type, dropping other authored edges", async () => {
    // The escape hatch is documented as "derived edges become visible"; the other half
    // is that it is a hard filter — naming a type removes every edge of every other
    // type, authored ones included.
    const graphPath = writeGraph("etype.json", nodesFrom(["A", "B", "C"]), [
      { source: "A", target: "B", type: "supersedes" },
      rel("A", "C"),
    ]);
    expect(await nodeIds("ancestors", { graphPath, id: "A" })).toEqual(["B", "C"]);
    expect(await nodeIds("ancestors", { graphPath, id: "A", edgeType: "related" })).toEqual(["C"]);
    expect(await nodeIds("ancestors", { graphPath, id: "A", edgeType: "supersedes" })).toEqual(["B"]);
    expect(await nodeIds("ancestors", { graphPath, id: "A", edgeType: "no-such-type" })).toEqual([]);
  });

  it("materializes a dangling target as an unknown-typed placeholder node", async () => {
    // The traversal never checks that a target resolves, so an id that only exists in
    // an edge is reported with empty title/path and doc_type "unknown".
    const graphPath = writeGraph("dangling.json", { A: node("A", { initiative: "my-initiative" }) }, [
      rel("A", "GHOST-9999"),
    ]);
    const result = await graphCore(ws.engine, "ancestors", { graphPath, id: "A" });
    if (!("nodes" in result)) throw new Error("expected nodes result");
    expect(result.nodes).toEqual([{ id: "GHOST-9999", title: "", doc_type: "unknown", status: undefined, path: "" }]);
    // An initiative filter reads graph.nodes[id]?.initiative, so the placeholder — which
    // has no node record at all — silently disappears instead of being reported.
    expect(await nodeIds("ancestors", { graphPath, id: "A", initiative: "my-initiative" })).toEqual([]);
  });
});

// ── graphology commodity layer: determinism, filters, exact numbers ──────────

describe("clusters / components / centrality determinism", () => {
  const cliqueIds = ["X1", "X2", "X3", "X4", "Y1", "Y2", "Y3", "Y4"];
  const clique = (ids: string[]) => ids.flatMap((a, i) => ids.slice(i + 1).map(b => rel(a, b)));
  const edges = [...clique(["X1", "X2", "X3", "X4"]), ...clique(["Y1", "Y2", "Y3", "Y4"]), rel("X1", "Y1")];

  let forwardPath: string;
  let shuffledPath: string;

  beforeAll(() => {
    forwardPath = writeGraph("order-a.json", nodesFrom(cliqueIds), edges);
    // Same logical graph: node keys reversed, edge list reversed, every edge flipped.
    // buildSourceGraphology sorts nodes and dedupes each undirected pair on a sorted
    // key precisely so this cannot matter — Louvain is otherwise order-sensitive.
    shuffledPath = writeGraph(
      "order-b.json",
      nodesFrom([...cliqueIds].reverse()),
      [...edges].reverse().map(e => rel(e.target, e.source)),
    );
  });

  it("produces byte-identical output regardless of graph.json node and edge order", async () => {
    for (const command of ["clusters", "components", "centrality"]) {
      expect(
        JSON.stringify(await graphCore(ws.engine, command, { graphPath: shuffledPath })),
        `${command} must not depend on stored ordering`,
      ).toBe(JSON.stringify(await graphCore(ws.engine, command, { graphPath: forwardPath })));
    }
  });

  it("returns the same components and centrality on repeated calls", async () => {
    for (const command of ["components", "centrality"]) {
      const first = JSON.stringify(await graphCore(ws.engine, command, { graphPath: forwardPath }));
      const second = JSON.stringify(await graphCore(ws.engine, command, { graphPath: forwardPath }));
      expect(second, `${command} must be stable across calls`).toBe(first);
    }
  });

  it("rounds modularity to four decimals while leaving PageRank scores raw", async () => {
    const result = await graphCore(ws.engine, "clusters", { graphPath: forwardPath });
    if (!("modularity" in result)) throw new Error("expected clusters result");
    expect(result.modularity).toBe(0.4231);
    expect(result.clusters.map(c => c.nodes.map(n => n.id))).toEqual([
      ["X1", "X2", "X3", "X4"],
      ["Y1", "Y2", "Y3", "Y4"],
    ]);
  });
});

describe("clusters and components size and ordering rules", () => {
  let graphPath: string;

  beforeAll(() => {
    // Four disjoint groups: 4-chain, 3-chain, 2-chain, singleton.
    graphPath = writeGraph("sizes.json", nodesFrom(["A1", "A2", "A3", "A4", "B1", "B2", "B3", "C1", "C2", "D1"]), [
      rel("A1", "A2"),
      rel("A2", "A3"),
      rel("A3", "A4"),
      rel("B1", "B2"),
      rel("B2", "B3"),
      rel("C1", "C2"),
    ]);
  });

  it("drops groups smaller than 3 from both components and clusters", async () => {
    // The pair C1-C2 and the singleton D1 are real structure that both commands hide,
    // so cluster membership does NOT sum to the node count.
    const comps = await graphCore(ws.engine, "components", { graphPath });
    if (!("components" in comps)) throw new Error("expected components result");
    expect(comps.components.map(c => c.nodes.map(n => n.id))).toEqual([
      ["A1", "A2", "A3", "A4"],
      ["B1", "B2", "B3"],
    ]);
    expect(comps.components.reduce((n, c) => n + c.size, 0)).toBe(7);

    const clusters = await graphCore(ws.engine, "clusters", { graphPath });
    if (!("clusters" in clusters)) throw new Error("expected clusters result");
    expect(clusters.clusters.map(c => c.size)).toEqual([4, 3]);
  });

  it("breaks a size tie on the first member id, ascending", async () => {
    const gp = writeGraph("sizes-tie.json", nodesFrom(["M1", "M2", "M3", "B1", "B2", "B3"]), [
      rel("M1", "M2"),
      rel("M2", "M3"),
      rel("B1", "B2"),
      rel("B2", "B3"),
    ]);
    const result = await graphCore(ws.engine, "components", { graphPath: gp });
    if (!("components" in result)) throw new Error("expected components result");
    // Stored order puts M first; the tiebreak reorders it behind B.
    expect(result.components.map(c => c.nodes[0].id)).toEqual(["B1", "M1"]);
  });

  it("returns the empty-substrate shape when no source node survives the filter", async () => {
    // A wiki-only graph has g.order === 0, the early-return branch in each function.
    const gp = writeGraph("wiki-only.json", { W: node("W", { doc_type: "wiki" }) }, []);
    expect(await graphCore(ws.engine, "clusters", { graphPath: gp })).toEqual({
      command: "clusters",
      algorithm: "louvain",
      resolution: 1,
      modularity: 0,
      trustworthy: false,
      clusters: [],
    });
    expect(await graphCore(ws.engine, "components", { graphPath: gp })).toEqual({
      command: "components",
      components: [],
    });
    expect(await graphCore(ws.engine, "centrality", { graphPath: gp })).toEqual({
      command: "centrality",
      algorithm: "pagerank",
      ranked: [],
    });
  });
});

describe("centrality scores", () => {
  it("ranks by exact PageRank score, breaks ties by id, and scores isolated nodes", async () => {
    // Star: four leaves point at H. ISO has no edges at all but is still a source node,
    // so it is scored (the teleport-only mass) rather than omitted.
    const graphPath = writeGraph("centrality.json", nodesFrom(["H", "L1", "L2", "L3", "L4", "ISO"]), [
      rel("L1", "H"),
      rel("L2", "H"),
      rel("L3", "H"),
      rel("L4", "H"),
    ]);
    const result = await graphCore(ws.engine, "centrality", { graphPath });
    if (!("ranked" in result)) throw new Error("expected centrality result");

    expect(result.ranked.map(r => r.id)).toEqual(["H", "L1", "L2", "L3", "L4", "ISO"]);
    expect(result.ranked[0].score).toBeCloseTo(0.4618198660045174, 12);
    expect(result.ranked[5].score).toBeCloseTo(0.02912621359223301, 12);
    // The four leaves are structurally identical, so their scores are bit-identical and
    // the visible order is the id tiebreak, not the score.
    const leaves = result.ranked.slice(1, 5);
    expect(new Set(leaves.map(l => l.score)).size).toBe(1);
    expect(leaves[0].score).toBeCloseTo(0.12726348010081234, 12);
    // Scores are a distribution over every scored node.
    expect(result.ranked.reduce((sum, r) => sum + r.score, 0)).toBeCloseTo(1, 12);
    // Titles and doc types are joined back from the node record.
    expect(result.ranked[0]).toMatchObject({ id: "H", title: "Title H", doc_type: "adr" });
  });
});

describe("shortest path edge cases", () => {
  let graphPath: string;

  beforeAll(() => {
    graphPath = writeGraph("path.json", { A: node("A"), B: node("B"), W: node("W", { doc_type: "wiki" }) }, [
      { source: "W", target: "A", type: "sources" },
      rel("A", "B"),
    ]);
  });

  it("returns a zero-length path from a node to itself", async () => {
    const result = await graphCore(ws.engine, "path", { graphPath, id: "A", target: "A" });
    if (!("path" in result)) throw new Error("expected path result");
    expect(result).toEqual({
      command: "path",
      from: "A",
      to: "A",
      length: 0,
      path: [{ id: "A", title: "Title A", doc_type: "adr" }],
    });
  });

  it("returns null for a wiki endpoint, which exists as a node but not on the substrate", async () => {
    // requireNodeExists passes (W is in graph.nodes), then buildSourceGraphology drops
    // the wiki layer, so "no path" here means "not a source document", not "unrelated".
    const result = await graphCore(ws.engine, "path", { graphPath, id: "W", target: "A" });
    expect(result).toEqual({ command: "path", from: "W", to: "A", length: null, path: null });
  });
});

// ── contradictions: the selection rules, not the dedupe ──────────────────────

describe("contradictions selection rules", () => {
  const nodes: Record<string, GraphNode> = {
    "ADR-A": node("ADR-A", { initiative: "ini-1" }),
    "ADR-B": node("ADR-B", { status: "superseded", initiative: "ini-2" }),
    "ADR-C": node("ADR-C", { status: "archived", initiative: "ini-1" }),
    "EVID-1": node("EVID-1", { doc_type: "evidence", status: "superseded", initiative: "ini-1" }),
  };

  it("only considers `related` edges — a supersedes edge produces no pair", async () => {
    // The structural edge types (supersedes / resolves / refined_by) record an ordered
    // succession, which is agreement about history, not a contradiction.
    expect(contradictions(nodes, [{ source: "ADR-A", target: "ADR-B", type: "supersedes" }])).toEqual([]);
    expect(contradictions(nodes, [{ source: "ADR-A", target: "ADR-B", type: "refined_by" }])).toEqual([]);
    expect(contradictions(nodes, [rel("ADR-A", "ADR-B")])).toEqual([["ADR-A", "ADR-B"]]);
  });

  it("treats only superseded / rejected / blocked as conflicting statuses", async () => {
    expect(contradictions(nodes, [rel("ADR-A", "ADR-C")])).toEqual([]);
    for (const status of ["superseded", "rejected", "blocked"]) {
      const conflicting = { ...nodes, "ADR-C": node("ADR-C", { status, initiative: "ini-1" }) };
      expect(contradictions(conflicting, [rel("ADR-A", "ADR-C")]), status).toEqual([["ADR-A", "ADR-C"]]);
    }
  });

  it("keeps a pair when EITHER endpoint matches the initiative filter", async () => {
    // Unlike the traversal commands, which drop nodes outside the initiative, the filter
    // here is a disjunction: an ini-1 query returns a pair whose conflicting doc is ini-2.
    expect(contradictions(nodes, [rel("ADR-A", "ADR-B")], "ini-1")).toEqual([["ADR-A", "ADR-B"]]);
    expect(contradictions(nodes, [rel("ADR-A", "ADR-B")], "ini-2")).toEqual([["ADR-A", "ADR-B"]]);
    expect(contradictions(nodes, [rel("ADR-A", "ADR-B")], "ini-3")).toEqual([]);
  });

  // The evidence guard tests EITHER endpoint's doc_type, so a reciprocal ADR/EVID link is
  // filtered in both directions — the case the guard exists to prevent no longer comes
  // back through the reverse edge.
  it("excludes an evidence pair in either direction", async () => {
    expect(contradictions(nodes, [rel("ADR-A", "EVID-1")])).toEqual([]);
    expect(contradictions(nodes, [rel("ADR-A", "EVID-1"), rel("EVID-1", "ADR-A")])).toEqual([]);
  });
});

// ── derived blocked_by: the taxonomy's negative space ────────────────────────

describe("deriveBlockedEdges taxonomy", () => {
  it("gates only in-progress adr/rfc/report docs on a draft-or-proposed ADR", async () => {
    const nodes: Record<string, GraphNode> = {
      "ADR-GATE": node("ADR-GATE", { status: "draft" }),
      // `blocked` is a conflict status elsewhere but is NOT an in-progress status here.
      "RFC-STATUS-BLOCKED": node("RFC-STATUS-BLOCKED", { doc_type: "rfc", status: "blocked" }),
      "PLAN-DRAFT": node("PLAN-DRAFT", { doc_type: "plan", status: "draft" }),
      "EVID-DRAFT": node("EVID-DRAFT", { doc_type: "evidence", status: "draft" }),
      "RFC-OK": node("RFC-OK", { doc_type: "rfc", status: "draft" }),
      // A gating doc must be an ADR: a draft RFC gates nothing.
      "RFC-GATE": node("RFC-GATE", { doc_type: "rfc", status: "draft" }),
      "RFC-VIA-RFC": node("RFC-VIA-RFC", { doc_type: "rfc", status: "draft" }),
      "ADR-ARCHIVED": node("ADR-ARCHIVED", { status: "archived" }),
      "RFC-VIA-ARCHIVED": node("RFC-VIA-ARCHIVED", { doc_type: "rfc", status: "draft" }),
      "RFC-SELF": node("RFC-SELF", { doc_type: "rfc", status: "draft" }),
    };
    const derived = deriveBlockedEdges(nodes, [
      rel("RFC-STATUS-BLOCKED", "ADR-GATE"),
      rel("PLAN-DRAFT", "ADR-GATE"),
      rel("EVID-DRAFT", "ADR-GATE"),
      rel("RFC-OK", "ADR-GATE"),
      rel("RFC-VIA-RFC", "RFC-GATE"),
      rel("RFC-VIA-ARCHIVED", "ADR-ARCHIVED"),
      rel("RFC-SELF", "RFC-SELF"),
    ]);
    expect(derived).toEqual([{ source: "RFC-OK", target: "ADR-GATE", type: "blocked_by", derived: true }]);
  });

  it("does not route a dependency through an evidence document", async () => {
    // Evidence is dropped from the dependency pool entirely, so it cannot act as a hop
    // between a blockable doc and the ADR that would gate it.
    const nodes: Record<string, GraphNode> = {
      "ADR-GATE": node("ADR-GATE", { status: "proposed" }),
      "EVID-1": node("EVID-1", { doc_type: "evidence" }),
      "RFC-1": node("RFC-1", { doc_type: "rfc", status: "draft" }),
    };
    expect(deriveBlockedEdges(nodes, [rel("RFC-1", "EVID-1"), rel("EVID-1", "ADR-GATE")])).toEqual([]);
    // Linked directly, the same RFC is gated — so the empty result above is the evidence
    // exclusion, not a missing status/type condition.
    expect(deriveBlockedEdges(nodes, [rel("RFC-1", "ADR-GATE")])).toEqual([
      { source: "RFC-1", target: "ADR-GATE", type: "blocked_by", derived: true },
    ]);
  });

  it("leaves equal-fan-out gating docs in edge-discovery order, with no id tiebreak", async () => {
    // gatingDocs sorts on blocks_count alone. V8's stable sort then preserves Map
    // insertion order, i.e. the order the blocked_by edges appear in graph.json — so
    // "Z" outranks "A". Any resort (or a Map replaced by a plain object, whose string
    // keys keep insertion order only for non-numeric ids) shows up here.
    const nodes: Record<string, GraphNode> = {
      Z: node("Z", { status: "draft" }),
      A: node("A", { status: "draft" }),
      R1: node("R1", { doc_type: "rfc", status: "draft" }),
      R2: node("R2", { doc_type: "rfc", status: "draft" }),
    };
    const result = gatingDocs(nodes, [
      { source: "R1", target: "Z", type: "blocked_by", derived: true },
      { source: "R2", target: "A", type: "blocked_by", derived: true },
    ]);
    expect(result.map(g => [g.id, g.blocks_count])).toEqual([
      ["Z", 1],
      ["A", 1],
    ]);
  });
});

// ── store: load failures, fingerprinting, freshness ──────────────────────────

describe("loadGraph failure messages", () => {
  it("names the path it could not read and the tool that fixes it", async () => {
    await expect(
      graphCore(ws.engine, "ancestors", { graphPath: join(ws.root, "no-such-graph.json"), id: "A" }),
    ).rejects.toThrow(`graph.json not found at ${join(ws.root, "no-such-graph.json")}. Rebuild with rebuild_graph.`);
  });

  it("reports a parse failure as malformed, not as missing", async () => {
    const bad = join(ws.root, "malformed.json");
    writeFileSync(bad, "{not json");
    await expect(graphCore(ws.engine, "ancestors", { graphPath: bad, id: "A" })).rejects.toThrow(
      /^graph\.json is malformed: /,
    );
  });
});

describe("computeSourceHash", () => {
  it("is a 16-char hex digest, order-independent, content-sensitive, and mtime-blind", async () => {
    const a = ws.writeRaw(join(ws.root, "hash-a.md"), "a");
    const b = ws.writeRaw(join(ws.root, "hash-b.md"), "b");

    const hash = computeSourceHash(ws.engine, [a, b]);
    expect(hash).toMatch(/^[0-9a-f]{16}$/);
    // The entry list is sorted before hashing, so walker order cannot change the result
    // — the property that lets checkStatus compare against a build from another process.
    expect(computeSourceHash(ws.engine, [b, a])).toBe(hash);

    // A touch is not a change: the digest is over content, so a checkout or a copy to
    // another machine (both of which rewrite every mtime) leaves it alone.
    const future = new Date(Date.now() + 60_000);
    utimesSync(a, future, future);
    expect(computeSourceHash(ws.engine, [a, b])).toBe(hash);

    writeFileSync(a, "a2");
    expect(computeSourceHash(ws.engine, [a, b])).not.toBe(hash);
  });

  it("hashes a missing path as absent rather than throwing or skipping it", async () => {
    const a = join(ws.root, "hash-a.md");
    const ghostOne = computeSourceHash(ws.engine, [a, join(ws.root, "ghost-1.md")]);
    const ghostTwo = computeSourceHash(ws.engine, [a, join(ws.root, "ghost-2.md")]);
    expect(ghostOne).toMatch(/^[0-9a-f]{16}$/);
    // The path itself is still part of the digest, so two different missing files differ.
    expect(ghostOne).not.toBe(ghostTwo);
  });

  it("hashes an empty file list to the digest of the empty string", async () => {
    expect(computeSourceHash(ws.engine, [])).toBe(createHash("sha256").update("").digest("hex").slice(0, 16));
  });

  it("is root-relative, so the same files hash differently under an engine rooted elsewhere", async () => {
    // Paths go through engine.relativePath(). This is the M10 trap: absolute at build
    // time and relative at check time meant the hashes never matched. Any move to
    // absolute paths (a plausible side effect of swapping the walker) must fail here.
    const a = join(ws.root, "hash-a.md");
    const b = join(ws.root, "hash-b.md");
    const fromRoot = computeSourceHash(ws.engine, [a, b]);
    const nested = createEngine({ root: ws.sourceRoot, config: presetConfig() });
    expect(computeSourceHash(nested, [a, b])).not.toBe(fromRoot);
  });
});

describe("checkStatus", () => {
  let statusWs: TempWorkspace;

  beforeAll(() => {
    statusWs = new TempWorkspace();
    statusWs.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    statusWs.writeSource("my-initiative/decisions/accepted/ADR-PROJ-0001.md", {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "Alpha",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
    });
    statusWs.writeSource("my-initiative/proposals/RFC-0001.md", {
      doc_type: "rfc",
      id: "RFC-0001",
      title: "Beta",
      status: "draft",
      initiative: "my-initiative",
      date: "2026-01-02",
    });
  });

  afterAll(() => statusWs.cleanup());

  it("stays fresh across a touch and names the workspace-relative files whose content changed", async () => {
    const graph = await buildGraphCore(statusWs.engine);
    const touched = join(statusWs.sourceRoot, "my-initiative", "proposals", "RFC-0001.md");
    const future = new Date(Date.now() + 60_000);
    utimesSync(touched, future, future);
    expect(await checkStatus(statusWs.engine, "graph.json", graph.meta)).toEqual({ fresh: true, changed: [] });

    writeFileSync(touched, readFileSync(touched, "utf-8").replace('title: "Beta"', 'title: "Beta 2"'));
    expect(await checkStatus(statusWs.engine, "graph.json", graph.meta)).toEqual({
      fresh: false,
      changed: ["source/initiatives/my-initiative/proposals/RFC-0001.md"],
    });
  });

  it("reports a deletion as stale and names the deleted file", async () => {
    // The recorded fingerprint names every file the build read, so a file that no
    // longer exists is reported by comparing the maps, not by re-walking the corpus.
    const graph = await buildGraphCore(statusWs.engine);
    rmSync(join(statusWs.sourceRoot, "my-initiative", "proposals", "RFC-0001.md"));
    expect(await checkStatus(statusWs.engine, "graph.json", graph.meta)).toEqual({
      fresh: false,
      changed: ["source/initiatives/my-initiative/proposals/RFC-0001.md"],
    });
  });

  it("reports everything changed for a graph that recorded no per-file fingerprint", async () => {
    const graph = await buildGraphCore(statusWs.engine);
    const { fingerprint, ...legacyMeta } = graph.meta;
    void fingerprint;
    const status = await checkStatus(statusWs.engine, "graph.json", { ...legacyMeta, source_hash: "stale" });
    expect(status.fresh).toBe(false);
    expect(status.changed).toEqual(Object.keys(graph.meta.fingerprint!).sort());
  });
});

describe("getGraphStatus", () => {
  // A corrupt graph.json is reported through the same channel a version mismatch uses —
  // "the file is there but this engine will not read it" (rebuildRequired/rebuildReason) —
  // rather than as `{exists: false}`, which is the answer for no file at all.
  it("reports a corrupt graph.json as present-but-rebuild-required", async () => {
    const statusWs = new TempWorkspace();
    try {
      expect(getGraphStatus(statusWs.engine)).toEqual({ exists: false });
      writeFileSync(join(statusWs.root, "graph.json"), "{corrupt");
      expect(getGraphStatus(statusWs.engine)).toMatchObject({ exists: true, rebuildRequired: true });
    } finally {
      statusWs.cleanup();
    }
  });
});

// ── build: the scan surface and the emitted artifact ─────────────────────────

describe("buildGraphCore scan surface", () => {
  let buildWs: TempWorkspace;

  beforeAll(() => {
    buildWs = new TempWorkspace();
    buildWs.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    buildWs.writeSource("my-initiative/decisions/accepted/ADR-PROJ-0001.md", {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "Alpha",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
      links: ["RFC-0001"],
    });
    buildWs.writeSource("my-initiative/proposals/RFC-0001.md", {
      doc_type: "rfc",
      id: "RFC-0001",
      title: "Beta",
      status: "draft",
      initiative: "my-initiative",
      date: "2026-01-02",
    });
    buildWs.writeSource("my-initiative/context/charter.md", {
      doc_type: "charter",
      id: "CHARTER",
      title: "Charter",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-03",
    });
    buildWs.writeWiki("guides/one.md", {
      title: "Guide",
      summary: "s",
      category: "guide",
      intent: "execute",
      sources: ["ADR-PROJ-0001", "CHARTER"],
      last_updated: "2026-01-04",
      last_operation: "generate",
      initiative: "my-initiative",
    });
    // Skipped by WIKI_SKIP_FILES even though it is a well-formed page with sources.
    buildWs.writeWiki("index.md", {
      title: "Index",
      summary: "s",
      category: "guide",
      intent: "orient",
      sources: ["ADR-PROJ-0001"],
      last_updated: "2026-01-04",
      last_operation: "generate",
      initiative: "my-initiative",
    });
    // No `sources` → not a node, and emits no edges.
    buildWs.writeWiki("no-sources.md", {
      title: "Loose page",
      summary: "s",
      category: "guide",
      intent: "orient",
      last_updated: "2026-01-04",
      last_operation: "generate",
      initiative: "my-initiative",
    });
  });

  afterAll(() => buildWs.cleanup());

  it("scans five per-initiative subdirs plus shared reports plus the wiki, in that order", async () => {
    // The order is load-bearing for checkStatus, which subtracts the wiki root from this
    // list by string equality and re-walks the rest. Paths are workspace-relative.
    const graph = await buildGraphCore(buildWs.engine);
    expect(graph.meta.scanned_dirs).toEqual([
      "source/initiatives/my-initiative/decisions",
      "source/initiatives/my-initiative/proposals",
      "source/initiatives/my-initiative/evidence",
      "source/reports",
      "source/initiatives/my-initiative/context",
      "source/initiatives/my-initiative/plan",
      "wiki",
    ]);
  });

  it("namespaces the charter, ids the wiki page by its path, and skips index/sources-less pages", async () => {
    const graph = await buildGraphCore(buildWs.engine);
    expect(Object.keys(graph.nodes).sort()).toEqual([
      "ADR-PROJ-0001",
      "RFC-0001",
      "my-initiative/CHARTER",
      "wiki/guides/one",
    ]);
    expect(graph.nodes["wiki/guides/one"]).toEqual({
      id: "wiki/guides/one",
      doc_type: "wiki",
      title: "Guide",
      summary: "s",
      status: undefined,
      initiative: "my-initiative",
      tags: undefined,
      date: undefined,
      category: "guide",
      intent: "execute",
      sources: ["ADR-PROJ-0001", "CHARTER"],
      path: "wiki/guides/one.md",
    });
    // The wiki page names the charter by its RAW id; the builder re-resolves it against
    // the namespaced node so the edge does not dangle.
    expect(graph.edges).toEqual([
      { source: "ADR-PROJ-0001", target: "RFC-0001", type: "related" },
      { source: "wiki/guides/one", target: "ADR-PROJ-0001", type: "sources" },
      { source: "wiki/guides/one", target: "my-initiative/CHARTER", type: "sources" },
    ]);
    expect(graph.meta.node_count).toBe(4);
    expect(graph.meta.edge_count).toBe(3);
  });

  it("drops the wiki when explicit dirs are given, unless includeWiki is set", async () => {
    const decisions = join(buildWs.sourceRoot, "my-initiative", "decisions");
    const scoped = await buildGraphCore(buildWs.engine, { dirs: [decisions] });
    expect(Object.keys(scoped.nodes)).toEqual(["ADR-PROJ-0001"]);
    expect(scoped.meta.scanned_dirs).toEqual(["source/initiatives/my-initiative/decisions"]);
    // The link to RFC-0001 still becomes an edge — a target outside the scanned dirs is
    // kept as a dangling id, never dropped.
    expect(scoped.edges).toEqual([{ source: "ADR-PROJ-0001", target: "RFC-0001", type: "related" }]);

    const withWiki = await buildGraphCore(buildWs.engine, { dirs: [decisions], includeWiki: true });
    expect(Object.keys(withWiki.nodes)).toEqual(["ADR-PROJ-0001", "wiki/guides/one"]);
    expect(withWiki.meta.scanned_dirs).toEqual(["source/initiatives/my-initiative/decisions", "wiki"]);
  });

  it("counts derived edges in meta.edge_count and writes graph.json at the cwd", async () => {
    // A draft RFC linked from a doc that links a draft ADR: one authored edge plus one
    // synthesized blocked_by, and edge_count is stamped after the derivation.
    buildWs.writeSource("my-initiative/decisions/draft/ADR-PROJ-0002.md", {
      doc_type: "adr",
      id: "ADR-PROJ-0002",
      title: "Gate",
      status: "draft",
      initiative: "my-initiative",
      date: "2026-01-05",
      links: ["RFC-0001"],
    });
    buildWs.reset();

    const summary = await rebuildGraph(buildWs.engine);
    expect(summary).toEqual({ nodeCount: 5, edgeCount: 5, schemaVersion: GRAPH_SCHEMA_VERSION });

    const onDisk = loadGraph(join(buildWs.root, "graph.json"));
    expect(onDisk.meta.edge_count).toBe(onDisk.edges.length);
    expect(onDisk.edges.filter(e => e.derived)).toEqual([
      { source: "RFC-0001", target: "ADR-PROJ-0002", type: "blocked_by", derived: true },
    ]);
    // queryGraph defaults to "graph.json" relative to the cwd, which is what the MCP
    // tool layer relies on.
    const status = await queryGraph(buildWs.engine, "status", {});
    expect(status).toMatchObject({ command: "status", fresh: true, changedFiles: [] });
  });

  it("rejects an unknown command by name", async () => {
    await expect(queryGraph(buildWs.engine, "nonsense", {})).rejects.toThrow("Unknown graph command: nonsense");
  });
});

// `related_sources` now applies the same `typeof rawTarget !== "string"` guard every other
// link field has. A number, a map, or any non-string entry is skipped and left for the
// schema to report, rather than materialized as a bogus "[object Object]" edge target.
// (The parser does not pre-coerce `related_sources` the way it does `links`, so the guard
// has to live here.)
describe("buildGraphCore related_sources entry handling", () => {
  it("skips non-string related_sources entries, leaving them for the schema", async () => {
    const reportWs = new TempWorkspace();
    try {
      reportWs.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
      reportWs.writeSource("my-initiative/decisions/accepted/ADR-PROJ-0001.md", {
        doc_type: "adr",
        id: "ADR-PROJ-0001",
        title: "Alpha",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
      });
      reportWs.writeReport("RPT-0001.md", {
        doc_type: "report",
        id: "RPT-0001",
        title: "Report",
        status: "open",
        initiative: "my-initiative",
        date: "2026-01-02",
        related_sources: ["ADR-PROJ-0001", 12345, { first: "map" }, { second: "map" }],
      });
      // The same shapes in `links`, which does guard: the number is coerced to a string
      // by the parser and the maps are dropped outright.
      reportWs.writeSource("my-initiative/proposals/RFC-0001.md", {
        doc_type: "rfc",
        id: "RFC-0001",
        title: "Beta",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-03",
        links: ["ADR-PROJ-0001", 12345, { first: "map" }],
      });

      const graph = await buildGraphCore(reportWs.engine);
      // Only the string entry becomes an edge; the number and both maps are skipped.
      expect(graph.edges.filter(e => e.source === "RPT-0001")).toEqual([
        { source: "RPT-0001", target: "ADR-PROJ-0001", type: "related" },
      ]);
      expect(graph.edges.filter(e => e.source === "RFC-0001")).toEqual([
        { source: "RFC-0001", target: "ADR-PROJ-0001", type: "related" },
        { source: "RFC-0001", target: "12345", type: "related" },
      ]);
    } finally {
      reportWs.cleanup();
    }
  });
});
