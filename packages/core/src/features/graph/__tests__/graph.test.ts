import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { graphCore } from "../query.js";
import { buildGraphCore } from "../build.js";
import { GRAPH_SCHEMA_VERSION } from "../version.js";
import type { GraphFile } from "../../../kernel/types.js";
import { createEngine } from "../../../kernel/engine.js";
import { presetConfig } from "@push-based/wikiphant-test-utils";

function node(id: string, overrides: Partial<GraphFile["nodes"][string]> = {}) {
  return { id, doc_type: "decision", title: `Title ${id}`, status: "accepted", path: `${id}.md`, ...overrides };
}

describe("graphCore traversal", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-test-"));
    graphPath = join(dir, "graph.json");

    // Chain A -> B -> C (each doc links to the one it builds on),
    // plus D -> A (D builds on A). A,B,D are ini-1; C is ini-2.
    const graph: GraphFile = {
      meta: {
        schema_version: GRAPH_SCHEMA_VERSION,
        built_at: "2026-01-01T00:00:00.000Z",
        node_count: 4,
        edge_count: 3,
        scanned_dirs: [],
        source_hash: "x",
      },
      nodes: {
        A: node("A", { initiative: "ini-1" }),
        B: node("B", { initiative: "ini-1", status: "superseded" }),
        C: node("C", { initiative: "ini-2" }),
        D: node("D", { initiative: "ini-1" }),
      },
      edges: [
        { source: "A", target: "B", type: "supersedes" },
        { source: "B", target: "C", type: "related" },
        { source: "D", target: "A", type: "related" },
      ],
    };
    writeFileSync(graphPath, JSON.stringify(graph));
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function ids(result: Awaited<ReturnType<typeof graphCore>>): string[] {
    if (!("nodes" in result)) throw new Error("expected nodes result");
    return result.nodes.map(n => n.id).sort();
  }

  it("ancestors follows outgoing links (what the doc builds on)", async () => {
    expect(
      ids(await graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", { graphPath, id: "A" })),
    ).toEqual(["B", "C"]);
    expect(
      ids(await graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", { graphPath, id: "C" })),
    ).toEqual([]);
  });

  it("descendants follows incoming links (what builds on the doc)", async () => {
    expect(
      ids(await graphCore(createEngine({ root: dir, config: presetConfig() }), "descendants", { graphPath, id: "C" })),
    ).toEqual(["A", "B", "D"]);
    expect(
      ids(await graphCore(createEngine({ root: dir, config: presetConfig() }), "descendants", { graphPath, id: "D" })),
    ).toEqual([]);
  });

  it("impact returns direct dependents by default (depth 1)", async () => {
    // impact is bounded to direct dependents; descendants gives the full closure.
    expect(
      ids(await graphCore(createEngine({ root: dir, config: presetConfig() }), "impact", { graphPath, id: "A" })),
    ).toEqual(["D"]);
    expect(
      ids(await graphCore(createEngine({ root: dir, config: presetConfig() }), "impact", { graphPath, id: "C" })),
    ).toEqual(["B"]);
    // an explicit depth restores deeper reach (matches descendants at sufficient depth).
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "impact", {
          graphPath,
          id: "C",
          depth: 5,
        }),
      ),
    ).toEqual(["A", "B", "D"]);
  });

  it("respects the depth limit", async () => {
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", {
          graphPath,
          id: "A",
          depth: 1,
        }),
      ),
    ).toEqual(["B"]);
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "descendants", {
          graphPath,
          id: "C",
          depth: 1,
        }),
      ),
    ).toEqual(["B"]);
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "descendants", {
          graphPath,
          id: "C",
          depth: 2,
        }),
      ),
    ).toEqual(["A", "B"]);
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", {
          graphPath,
          id: "A",
          depth: 0,
        }),
      ),
    ).toEqual([]);
  });

  it("applies the initiative filter to traversals", async () => {
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", {
          graphPath,
          id: "A",
          initiative: "ini-1",
        }),
      ),
    ).toEqual(["B"]);
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "descendants", {
          graphPath,
          id: "C",
          initiative: "ini-2",
        }),
      ),
    ).toEqual([]);
    expect(
      ids(
        await graphCore(createEngine({ root: dir, config: presetConfig() }), "impact", {
          graphPath,
          id: "C",
          initiative: "ini-1",
        }),
      ),
    ).toEqual(["B"]);
  });

  it("rejects a missing id with the MCP parameter name", async () => {
    await expect(
      graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", { graphPath }),
    ).rejects.toThrow('"id" is required');
  });

  it("rejects an unknown node id", async () => {
    await expect(
      graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", { graphPath, id: "NOPE" }),
    ).rejects.toThrow("not found in graph");
  });
});

// Traversal takes every stored edge verbatim: there is no per-type direction
// fix-up any more. extractEdges is the only place that knows which frontmatter
// fields are authored loser-side, and it emits those pre-flipped. This guards
// against reintroducing an INVERSE_LINK_TYPES-style flip in buildAdjacency,
// which would silently reverse every `refined_by` edge in the corpus.
describe("graphCore edge direction is taken verbatim", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-test-"));
    graphPath = join(dir, "graph.json");

    // Q --refined_by--> P as stored means "Q (the refiner) builds on P".
    // `refined_by` used to be flipped in traversal; it must not be now.
    const graph: GraphFile = {
      meta: {
        schema_version: GRAPH_SCHEMA_VERSION,
        built_at: "2026-01-01T00:00:00.000Z",
        node_count: 2,
        edge_count: 1,
        scanned_dirs: [],
        source_hash: "x",
      },
      nodes: {
        P: node("P", { doc_type: "question", status: "resolved" }),
        Q: node("Q"),
      },
      edges: [{ source: "Q", target: "P", type: "refined_by" }],
    };
    writeFileSync(graphPath, JSON.stringify(graph));
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("does not flip refined_by (or any other type) during traversal", async () => {
    const ids = async (cmd: string, id: string) => {
      const r = await graphCore(createEngine({ root: dir, config: presetConfig() }), cmd, { graphPath, id });
      if (!("nodes" in r)) throw new Error("expected nodes result");
      return r.nodes.map(n => n.id);
    };
    expect(await ids("ancestors", "Q")).toEqual(["P"]);
    expect(await ids("descendants", "P")).toEqual(["Q"]);
    expect(await ids("ancestors", "P")).toEqual([]);
    expect(await ids("impact", "P")).toEqual(["Q"]);
  });
});

describe("graphCore contradictions and clusters", () => {
  let dir: string;
  let graphPath: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-test-"));
    graphPath = join(dir, "graph.json");

    // A (accepted) and B (superseded) reference each other -> two edges, one pair.
    // E-F-G form a separate 3-node ini-2 component.
    const graph: GraphFile = {
      meta: {
        schema_version: GRAPH_SCHEMA_VERSION,
        built_at: "2026-01-01T00:00:00.000Z",
        node_count: 5,
        edge_count: 6,
        scanned_dirs: [],
        source_hash: "x",
      },
      nodes: {
        A: node("A", { initiative: "ini-1" }),
        B: node("B", { initiative: "ini-1", status: "superseded" }),
        E: node("E", { initiative: "ini-2" }),
        F: node("F", { initiative: "ini-2" }),
        G: node("G", { initiative: "ini-2" }),
      },
      edges: [
        { source: "A", target: "B", type: "related" },
        { source: "B", target: "A", type: "related" },
        { source: "E", target: "F", type: "related" },
        { source: "F", target: "G", type: "related" },
      ],
    };
    writeFileSync(graphPath, JSON.stringify(graph));
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("dedupes reciprocal contradiction pairs", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "contradictions", {
      graphPath,
    });
    if (!("pairs" in result)) throw new Error("expected pairs result");
    expect(result.pairs).toEqual([
      { accepted: { id: "A", title: "Title A" }, conflicting: { id: "B", title: "Title B", status: "superseded" } },
    ]);
  });

  it("applies the initiative filter to contradictions", async () => {
    const result = await graphCore(createEngine({ root: dir, config: presetConfig() }), "contradictions", {
      graphPath,
      initiative: "ini-2",
    });
    if (!("pairs" in result)) throw new Error("expected pairs result");
    expect(result.pairs).toEqual([]);
  });

  it("applies the initiative filter to clusters", async () => {
    const all = await graphCore(createEngine({ root: dir, config: presetConfig() }), "clusters", { graphPath });
    if (!("clusters" in all)) throw new Error("expected clusters result");
    expect(all.clusters.map(c => c.size).sort((a, b) => a - b)).toEqual([3]);

    const ini2 = await graphCore(createEngine({ root: dir, config: presetConfig() }), "clusters", {
      graphPath,
      initiative: "ini-2",
    });
    if (!("clusters" in ini2)) throw new Error("expected clusters result");
    expect(ini2.clusters).toHaveLength(1);

    const ini1 = await graphCore(createEngine({ root: dir, config: presetConfig() }), "clusters", {
      graphPath,
      initiative: "ini-1",
    });
    if (!("clusters" in ini1)) throw new Error("expected clusters result");
    expect(ini1.clusters).toEqual([]);
  });
});

describe("graphCore clusters without a decision, and renamed statuses", () => {
  let dir: string;
  let graphPath: string;
  const evid = (id: string, status = "active") => node(id, { doc_type: "evidence", status });
  const tri = (a: string, b: string, c: string) => [
    { source: a, target: b, type: "related" },
    { source: b, target: c, type: "related" },
    { source: c, target: a, type: "related" },
  ];

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-test-"));
    graphPath = join(dir, "graph.json");
    // Two separate triangles: evidence alone, and evidence with an accepted decision.
    const graph: GraphFile = {
      meta: {
        schema_version: GRAPH_SCHEMA_VERSION,
        built_at: "2026-01-01T00:00:00.000Z",
        node_count: 6,
        edge_count: 6,
        scanned_dirs: [],
        source_hash: "x",
      },
      nodes: {
        E1: evid("E1"),
        E2: evid("E2"),
        E3: evid("E3"),
        E4: evid("E4"),
        E5: evid("E5"),
        X: node("X"),
      },
      edges: [...tri("E1", "E2", "E3"), ...tri("E4", "E5", "X")],
    };
    writeFileSync(graphPath, JSON.stringify(graph));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const clusterIds = async (opts: Record<string, unknown>) => {
    const r = await graphCore(createEngine({ root: dir, config: presetConfig() }), "clusters", { graphPath, ...opts });
    if (!("clusters" in r)) throw new Error("expected clusters result");
    return r.clusters.map(c => c.nodes.map(n => n.id));
  };

  it("keeps the clusters of live evidence that hold no live decision", async () => {
    expect(await clusterIds({ type: "evidence", withoutType: "decision" })).toEqual([["E1", "E2", "E3"]]);
    expect(await clusterIds({ type: "evidence", withoutType: "decision", withoutStatus: ["rejected"] })).toHaveLength(
      2,
    );
    expect(await clusterIds({ type: "evidence" })).toHaveLength(2);
  });

  it("refuses without_type without type, and an unknown type", async () => {
    await expect(clusterIds({ withoutType: "decision" })).rejects.toThrow('"type" is required');
    await expect(clusterIds({ type: "nope" })).rejects.toThrow('Unknown type "nope"');
  });

  it("finds contradictions under the workspace's own decision status names", async () => {
    const config = presetConfig();
    config.types.decision.statuses = [
      { name: "proposal", live: true },
      { name: "adopted", live: true },
      { name: "dropped", live: false },
      { name: "superseded", live: false },
    ];
    writeFileSync(
      graphPath,
      JSON.stringify({
        meta: {
          schema_version: GRAPH_SCHEMA_VERSION,
          built_at: "x",
          node_count: 2,
          edge_count: 1,
          scanned_dirs: [],
          source_hash: "x",
        },
        nodes: { A: node("A", { status: "adopted" }), B: node("B", { status: "dropped" }) },
        edges: [{ source: "A", target: "B", type: "related" }],
      }),
    );
    const r = await graphCore(createEngine({ root: dir, config }), "contradictions", { graphPath });
    if (!("pairs" in r)) throw new Error("expected pairs result");
    expect(r.pairs.map(p => [p.accepted.id, p.conflicting.id])).toEqual([["A", "B"]]);
  });
});

describe("buildGraphCore edge source namespacing", () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-build-test-"));
    const docs = join(dir, "docs");
    mkdirSync(docs);

    // Two initiatives both have a plan doc with the same raw id PLAN-X.
    writeFileSync(
      join(docs, "plan-ini1.md"),
      [
        "---",
        "id: PLAN-X",
        "doc_type: plan",
        "title: Plan One",
        "initiative: ini-1",
        'links: ["DEC-T-0001"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(docs, "plan-ini2.md"),
      [
        "---",
        "id: PLAN-X",
        "doc_type: plan",
        "title: Plan Two",
        "initiative: ini-2",
        'links: ["DEC-T-0002"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(docs, "decision-1.md"),
      [
        "---",
        "id: DEC-T-0001",
        "doc_type: decision",
        "title: decision One",
        "status: accepted",
        "initiative: ini-1",
        'links: ["PLAN-X"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(docs, "decision-2.md"),
      [
        "---",
        "id: DEC-T-0002",
        "doc_type: decision",
        "title: decision Two",
        "status: accepted",
        "initiative: ini-2",
        "---",
        "Body",
      ].join("\n"),
    );
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("attributes per-initiative doc edges to the namespaced node, not a phantom", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), {
      dirs: [join(dir, "docs")],
    });

    expect(Object.keys(graph.nodes).sort()).toEqual(["DEC-T-0001", "DEC-T-0002", "ini-1/PLAN-X", "ini-2/PLAN-X"]);

    // Every edge source resolves to a real node.
    for (const edge of graph.edges) {
      expect(graph.nodes[edge.source], `edge source ${edge.source} should be a node`).toBeDefined();
    }

    // Each plan keeps its own outgoing edge; decision targets resolve to the namespaced plan.
    expect(graph.edges).toContainEqual({ source: "ini-1/PLAN-X", target: "DEC-T-0001", type: "related" });
    expect(graph.edges).toContainEqual({ source: "ini-2/PLAN-X", target: "DEC-T-0002", type: "related" });
    expect(graph.edges).toContainEqual({ source: "DEC-T-0001", target: "ini-1/PLAN-X", type: "related" });
  });
});

describe("buildGraphCore supersession edges from succeeded_by", () => {
  let dir: string;
  let docs: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-supersede-test-"));
    docs = join(dir, "docs");
    mkdirSync(docs);

    // Predecessor carries the authoritative `succeeded_by` array (no links).
    writeFileSync(
      join(docs, "decision-pred.md"),
      [
        "---",
        "id: DEC-T-0001",
        "doc_type: decision",
        "title: Predecessor",
        "status: superseded",
        "initiative: ini-1",
        'succeeded_by: ["DEC-T-0002"]',
        "---",
        "Body",
      ].join("\n"),
    );
    // Successor: nothing pointing back at all.
    writeFileSync(
      join(docs, "decision-succ.md"),
      [
        "---",
        "id: DEC-T-0002",
        "doc_type: decision",
        "title: Successor",
        "status: accepted",
        "initiative: ini-1",
        "---",
        "Body",
      ].join("\n"),
    );

    // A separate predecessor/successor pair where the predecessor names the SAME
    // successor twice in `succeeded_by` -> must dedup to exactly one edge.
    writeFileSync(
      join(docs, "decision-pred2.md"),
      [
        "---",
        "id: DEC-T-0003",
        "doc_type: decision",
        "title: Predecessor Two",
        "status: superseded",
        "initiative: ini-1",
        'succeeded_by: ["DEC-T-0004", "DEC-T-0004"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(docs, "decision-succ2.md"),
      [
        "---",
        "id: DEC-T-0004",
        "doc_type: decision",
        "title: Successor Two",
        "status: accepted",
        "initiative: ini-1",
        "---",
        "Body",
      ].join("\n"),
    );

    // A doc that names a successor in `succeeded_by` (derived `supersedes` edge) AND
    // names the same document in `refined_by` -> two differently-typed edges between
    // the same ordered pair; both coexist, no collision.
    writeFileSync(
      join(docs, "decision-pred3.md"),
      [
        "---",
        "id: DEC-T-0005",
        "doc_type: decision",
        "title: Predecessor Three",
        "status: superseded",
        "initiative: ini-1",
        'succeeded_by: ["DEC-T-0006"]',
        'refined_by: ["DEC-T-0006"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(docs, "decision-succ3.md"),
      [
        "---",
        "id: DEC-T-0006",
        "doc_type: decision",
        "title: Successor Three",
        "status: accepted",
        "initiative: ini-1",
        "---",
        "Body",
      ].join("\n"),
    );
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("(a) synthesizes exactly one successor->predecessor supersedes edge from succeeded_by alone", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    const superEdges = graph.edges.filter(e => e.type === "supersedes" && e.target === "DEC-T-0001");
    expect(superEdges).toEqual([{ source: "DEC-T-0002", target: "DEC-T-0001", type: "supersedes" }]);
  });

  it("(b) dedups when succeeded_by names the same successor twice", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    const superEdges = graph.edges.filter(
      e => e.type === "supersedes" && e.source === "DEC-T-0004" && e.target === "DEC-T-0003",
    );
    expect(superEdges).toEqual([{ source: "DEC-T-0004", target: "DEC-T-0003", type: "supersedes" }]);
  });

  it("(c) traversal reaches successor<->predecessor over the synthesized edge", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    const graphPath = join(dir, "graph.json");
    writeFileSync(graphPath, JSON.stringify(graph));

    const ids = async (cmd: string, id: string) => {
      const r = await graphCore(createEngine({ root: dir, config: presetConfig() }), cmd, { graphPath, id });
      if (!("nodes" in r)) throw new Error("expected nodes result");
      return r.nodes.map(n => n.id);
    };
    // descendants(predecessor) = what builds on it = the successor.
    expect(await ids("descendants", "DEC-T-0001")).toContain("DEC-T-0002");
    // ancestors(successor) = what it builds on = the predecessor.
    expect(await ids("ancestors", "DEC-T-0002")).toContain("DEC-T-0001");
  });

  it("(d) refined_by coexists with a succeeded_by-derived edge without collision", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    // Both are emitted successor -> predecessor; only the type distinguishes
    // them, so the dedupe key must keep both.
    expect(graph.edges).toContainEqual({ source: "DEC-T-0006", target: "DEC-T-0005", type: "supersedes" });
    expect(graph.edges).toContainEqual({ source: "DEC-T-0006", target: "DEC-T-0005", type: "refined_by" });
  });
});

// The flat `links: [ID, ID]` shape and the promoted top-level fields
// (succeeded_by / resolves / refined_by) — the whole authored link surface.
describe("buildGraphCore flat links and promoted top-level fields", () => {
  let dir: string;
  let docs: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-flatlinks-test-"));
    docs = join(dir, "docs");
    mkdirSync(docs);

    // Flat, untyped links — evidence and related merged into one list.
    writeFileSync(
      join(docs, "decision-flat.md"),
      [
        "---",
        "id: DEC-G-0001",
        "doc_type: decision",
        "title: Flat links",
        "status: accepted",
        "initiative: ini-1",
        'links: ["DEC-G-0002", "EVID-G-0001"]',
        "---",
        "Body",
      ].join("\n"),
    );
    // A second flat-linked doc pointing back, plus at the same evidence.
    writeFileSync(
      join(docs, "decision-back.md"),
      [
        "---",
        "id: DEC-G-0002",
        "doc_type: decision",
        "title: Back links",
        "status: accepted",
        "initiative: ini-1",
        'links: ["DEC-G-0001", "EVID-G-0001"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(docs, "evid.md"),
      [
        "---",
        "id: EVID-G-0001",
        "doc_type: evidence",
        "title: Evidence",
        "status: documented",
        "initiative: ini-1",
        "---",
        "Body",
      ].join("\n"),
    );

    // Multi-entry succeeded_by -> one supersedes edge per successor.
    writeFileSync(
      join(docs, "decision-succeeded.md"),
      [
        "---",
        "id: DEC-G-0003",
        "doc_type: decision",
        "title: Superseded three ways",
        "status: superseded",
        "initiative: ini-1",
        'succeeded_by: ["DEC-G-0004", "DEC-G-0005"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(docs, "decision-succ-a.md"),
      [
        "---",
        "id: DEC-G-0004",
        "doc_type: decision",
        "title: Successor A",
        "status: accepted",
        "initiative: ini-1",
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(docs, "decision-succ-b.md"),
      [
        "---",
        "id: DEC-G-0005",
        "doc_type: decision",
        "title: Successor B",
        "status: accepted",
        "initiative: ini-1",
        "---",
        "Body",
      ].join("\n"),
    );

    // Top-level resolves (forward-side) and refined_by (loser-side).
    writeFileSync(
      join(docs, "question.md"),
      [
        "---",
        "id: Q-G-0001",
        "doc_type: question",
        "title: Open question",
        "status: resolved",
        "initiative: ini-1",
        'refined_by: ["DEC-G-0006"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(docs, "decision-resolver.md"),
      [
        "---",
        "id: DEC-G-0006",
        "doc_type: decision",
        "title: Resolver",
        "status: accepted",
        "initiative: ini-1",
        'resolves: ["Q-G-0001"]',
        "---",
        "Body",
      ].join("\n"),
    );
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("produces one edge per entry of a flat links array, typed `related`", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    const fromFlat = graph.edges.filter(e => e.source === "DEC-G-0001");
    expect(fromFlat).toHaveLength(2);
    expect(fromFlat).toContainEqual({ source: "DEC-G-0001", target: "DEC-G-0002", type: "related" });
    // The evidence target comes through as `related` too — the flat list is untyped.
    expect(fromFlat).toContainEqual({ source: "DEC-G-0001", target: "EVID-G-0001", type: "related" });
  });

  it("emits no typed link edges at all — every links entry is `related`", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    expect(graph.edges).toContainEqual({ source: "DEC-G-0002", target: "DEC-G-0001", type: "related" });
    // The evidence target is `related` too; there is no `evidence` edge type any more.
    expect(graph.edges).toContainEqual({ source: "DEC-G-0002", target: "EVID-G-0001", type: "related" });
    const retired = ["evidence", "depends_on", "resolved_by", "absorbs", "absorbed_by", "partially_superseded_by"];
    expect(graph.edges.filter(e => retired.includes(e.type))).toEqual([]);
  });

  it("synthesizes one supersedes edge per succeeded_by entry, successor -> predecessor", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    const edges = graph.edges.filter(e => e.type === "supersedes" && e.target === "DEC-G-0003");
    expect(edges).toHaveLength(2);
    expect(edges).toContainEqual({ source: "DEC-G-0004", target: "DEC-G-0003", type: "supersedes" });
    expect(edges).toContainEqual({ source: "DEC-G-0005", target: "DEC-G-0003", type: "supersedes" });
  });

  it("both successors of a multi-entry succeeded_by are reachable by traversal", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    const graphPath = join(dir, "graph.json");
    writeFileSync(graphPath, JSON.stringify(graph));
    const r = await graphCore(createEngine({ root: dir, config: presetConfig() }), "descendants", {
      graphPath,
      id: "DEC-G-0003",
    });
    if (!("nodes" in r)) throw new Error("expected nodes result");
    const ids = r.nodes.map(n => n.id);
    expect(ids).toContain("DEC-G-0004");
    expect(ids).toContain("DEC-G-0005");
  });

  it("synthesizes resolves forward-side and refined_by pre-flipped", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    // resolves: the settling decision points at what it settled — already oriented
    // "source builds on target".
    expect(graph.edges).toContainEqual({ source: "DEC-G-0006", target: "Q-G-0001", type: "resolves" });
    // refined_by is AUTHORED loser-side on Q-G-0001, but extractEdges emits it
    // pre-flipped: refiner -> refined. Nothing downstream reorients it, so this
    // direction is the whole contract.
    expect(graph.edges).toContainEqual({ source: "DEC-G-0006", target: "Q-G-0001", type: "refined_by" });
    expect(graph.edges).not.toContainEqual({ source: "Q-G-0001", target: "DEC-G-0006", type: "refined_by" });
  });

  it("traversal has the refiner building on the refined doc", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    const graphPath = join(dir, "graph.json");
    writeFileSync(graphPath, JSON.stringify(graph));
    const r = await graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", {
      graphPath,
      id: "DEC-G-0006",
      depth: 1,
    });
    if (!("nodes" in r)) throw new Error("expected nodes result");
    expect(r.nodes.map(n => n.id)).toContain("Q-G-0001");
  });
});

// ── derived blocked_by, end-to-end ───────────────────────────────────────────

// The extractEdges -> deriveBlockedEdges pipeline, exercised through a real build
// rather than a hand-written graph.json. DEP_EDGE_TYPES used to be
// {related, depends_on}; `depends_on` was a link-map sub-key and the flat `links`
// list cannot produce one, so the set narrowed to {related}. These pin that the
// narrowing changed nothing a document can actually express: every gating relation
// below is `related`-driven, and the retired field carries no signal.
describe("buildGraphCore derives blocked_by from `related` edges", () => {
  let dir: string;
  let docs: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-blocked-derive-"));
    docs = join(dir, "docs");
    mkdirSync(docs);

    const doc = (file: string, lines: string[]) =>
      writeFileSync(join(docs, file), ["---", ...lines, "---", "Body"].join("\n"));

    // A draft decision gates the two in-progress docs that link to it.
    doc("decision-gate.md", [
      "id: DEC-B-0001",
      "doc_type: decision",
      "title: Gate",
      "status: draft",
      "initiative: ini-1",
    ]);
    doc("question-blocked.md", [
      "id: Q-B-0001",
      "doc_type: question",
      "title: Blocked",
      "status: draft",
      "initiative: ini-1",
      'links: ["DEC-B-0001"]',
    ]);
    // A report reaches its subject through related_sources, not links.
    doc("rpt.md", [
      "id: RPT-B-0001",
      "doc_type: report",
      "title: Report",
      "status: open",
      "initiative: ini-1",
      'related_sources: ["DEC-B-0001"]',
    ]);

    // An accepted decision gates nothing.
    doc("decision-accepted.md", [
      "id: DEC-B-0002",
      "doc_type: decision",
      "title: Settled",
      "status: accepted",
      "initiative: ini-1",
    ]);
    doc("question-unblocked.md", [
      "id: Q-B-0002",
      "doc_type: question",
      "title: Unblocked",
      "status: draft",
      "initiative: ini-1",
      'links: ["DEC-B-0002"]',
    ]);

    // The link is authored on the GATING side: only the symmetric-`related`
    // branch of deriveBlockedEdges can find this one.
    doc("decision-proposed.md", [
      "id: DEC-B-0003",
      "doc_type: decision",
      "title: Proposed",
      "status: draft",
      "initiative: ini-1",
      'links: ["Q-B-0003"]',
    ]);
    doc("question-reverse.md", [
      "id: Q-B-0003",
      "doc_type: question",
      "title: Reverse",
      "status: draft",
      "initiative: ini-1",
    ]);

    // The retired `depends_on` field, written out longhand. Nothing reads it.
    doc("question-legacy.md", [
      "id: Q-B-0004",
      "doc_type: question",
      "title: Legacy depends_on",
      "status: draft",
      "initiative: ini-1",
      'depends_on: ["DEC-B-0001"]',
    ]);
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("derives one blocked_by edge per in-progress doc linked to a not-yet-accepted decision", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    const derived = graph.edges.filter(e => e.type === "blocked_by");
    expect(derived).toContainEqual({ source: "Q-B-0001", target: "DEC-B-0001", type: "blocked_by", derived: true });
    expect(derived).toContainEqual({ source: "RPT-B-0001", target: "DEC-B-0001", type: "blocked_by", derived: true });
    // Authored on the gating side — reached only because `related` is symmetric.
    expect(derived).toContainEqual({ source: "Q-B-0003", target: "DEC-B-0003", type: "blocked_by", derived: true });
    expect(derived).toHaveLength(3);
  });

  it("does not gate on an accepted decision", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    expect(graph.edges.filter(e => e.type === "blocked_by" && e.target === "DEC-B-0002")).toEqual([]);
  });

  it("emits no depends_on edge, and a document's depends_on field gates nothing", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    // Narrowing DEP_EDGE_TYPES to {related} removed a type the builder cannot emit.
    expect(graph.edges.filter(e => e.type === "depends_on")).toEqual([]);
    expect(graph.edges.filter(e => e.source === "Q-B-0004")).toEqual([]);
    expect(graph.edges.filter(e => e.type === "blocked_by" && e.source === "Q-B-0004")).toEqual([]);
  });

  it("blocked and gating read the derived edges unchanged", async () => {
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    const graphPath = join(dir, "graph.json");
    writeFileSync(graphPath, JSON.stringify(graph));

    const blocked = await graphCore(createEngine({ root: dir, config: presetConfig() }), "blocked", { graphPath });
    if (!("blocked" in blocked)) throw new Error("expected blocked result");
    expect(blocked.blocked.map(b => b.id).sort()).toEqual(["Q-B-0001", "Q-B-0003", "RPT-B-0001"]);
    expect(blocked.blocked.find(b => b.id === "Q-B-0001")!.gated_by.map(g => g.id)).toEqual(["DEC-B-0001"]);

    const gating = await graphCore(createEngine({ root: dir, config: presetConfig() }), "gating", { graphPath });
    if (!("gating" in gating)) throw new Error("expected gating result");
    // DEC-B-0001 blocks the open question and the report; DEC-B-0003 blocks one doc.
    expect(gating.gating.map(g => [g.id, g.blocks_count])).toEqual([
      ["DEC-B-0001", 2],
      ["DEC-B-0003", 1],
    ]);
  });
});

// ── graph.json schema version guard ──────────────────────────────────────────

// The stored edge tuple for `refined_by` changed between engine versions: v1 stored
// it as authored (refined -> refiner) and flipped it at query time; v2 stores it
// pre-flipped and flips nothing. A deployment that upgrades the engine without
// running rebuild_graph therefore traverses those edges BACKWARDS — same ids, same
// counts, plausible output, wrong direction. The version stamp turns that silent
// wrong answer into a refusal.
describe("graph.json schema version guard", () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "graph-version-"));
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  // A v1-era file: Q-V-0001 authored `refined_by: [DEC-V-0001]`, stored unflipped.
  // Read verbatim by this engine that tuple asserts "the open question builds on the decision",
  // which is the exact inversion of what the author wrote.
  function legacyGraph(schemaVersion?: number): GraphFile {
    return {
      meta: {
        ...(schemaVersion === undefined ? {} : { schema_version: schemaVersion }),
        built_at: "2026-01-01T00:00:00.000Z",
        node_count: 2,
        edge_count: 1,
        scanned_dirs: [],
        source_hash: "x",
      },
      nodes: {
        "Q-V-0001": node("Q-V-0001", { doc_type: "question", status: "resolved" }),
        "DEC-V-0001": node("DEC-V-0001"),
      },
      edges: [{ source: "Q-V-0001", target: "DEC-V-0001", type: "refined_by" }],
    };
  }

  function write(name: string, graph: GraphFile): string {
    const p = join(dir, name);
    writeFileSync(p, JSON.stringify(graph));
    return p;
  }

  it("stamps the current version on every build", async () => {
    const docs = join(dir, "docs");
    mkdirSync(docs, { recursive: true });
    writeFileSync(
      join(docs, "decision.md"),
      [
        "---",
        "id: DEC-V-0100",
        "doc_type: decision",
        "title: One",
        "status: accepted",
        "initiative: ini-1",
        "---",
        "Body",
      ].join("\n"),
    );
    const graph = await buildGraphCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [docs] });
    expect(graph.meta.schema_version).toBe(GRAPH_SCHEMA_VERSION);
  });

  it("refuses an unstamped (pre-versioning) graph.json instead of traversing it", async () => {
    const graphPath = write("legacy-unstamped.json", legacyGraph());
    await expect(
      graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", { graphPath, id: "Q-V-0001" }),
    ).rejects.toThrow(/rebuild_graph required/);
    // Every reader path, not just traversal.
    await expect(
      graphCore(createEngine({ root: dir, config: presetConfig() }), "blocked", { graphPath }),
    ).rejects.toThrow(/rebuild_graph required/);
    await expect(
      graphCore(createEngine({ root: dir, config: presetConfig() }), "status", { graphPath }),
    ).rejects.toThrow(/rebuild_graph required/);
  });

  it("refuses a graph.json stamped with an older version", async () => {
    const graphPath = write("legacy-v1.json", legacyGraph(GRAPH_SCHEMA_VERSION - 1));
    await expect(
      graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", { graphPath, id: "Q-V-0001" }),
    ).rejects.toThrow(new RegExp(`built at schema v${GRAPH_SCHEMA_VERSION - 1}`));
  });

  it("refuses a graph.json from a newer engine, with a different message", async () => {
    const graphPath = write("future.json", legacyGraph(GRAPH_SCHEMA_VERSION + 1));
    await expect(
      graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", { graphPath, id: "Q-V-0001" }),
    ).rejects.toThrow(/newer than this engine/);
  });

  it("the refusal is what stands between the reader and a backwards answer", async () => {
    // Same bytes, mislabelled as current: the engine now traverses the v1 tuple
    // verbatim and reports that the REFINED doc builds on its REFINER. This is the
    // wrong answer the guard exists to prevent — it is only reachable by lying
    // about the version.
    const graphPath = write("mislabelled.json", legacyGraph(GRAPH_SCHEMA_VERSION));
    const r = await graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", {
      graphPath,
      id: "Q-V-0001",
    });
    if (!("nodes" in r)) throw new Error("expected nodes result");
    expect(r.nodes.map(n => n.id)).toEqual(["DEC-V-0001"]);
    // Correct v2 storage is the opposite tuple, and yields the opposite answer.
    const fixed = write("restamped.json", {
      ...legacyGraph(GRAPH_SCHEMA_VERSION),
      edges: [{ source: "DEC-V-0001", target: "Q-V-0001", type: "refined_by" }],
    });
    const ok = await graphCore(createEngine({ root: dir, config: presetConfig() }), "ancestors", {
      graphPath: fixed,
      id: "Q-V-0001",
    });
    if (!("nodes" in ok)) throw new Error("expected nodes result");
    expect(ok.nodes.map(n => n.id)).toEqual([]);
  });
});
