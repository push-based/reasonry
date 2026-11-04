/**
 * Whole-graph analysis: orphans and coverage over the adjacency maps, and the
 * graphology commodity layer (communities, centrality, shortest path, connected
 * components) over an undirected view of the source layer.
 */

import type { GraphStatuses } from "../../kernel/config/types.js";
import { UndirectedGraph } from "graphology";
import louvainImport from "graphology-communities-louvain";
import pagerankImport from "graphology-metrics/centrality/pagerank.js";
import { bidirectional } from "graphology-shortest-path/unweighted.js";
import { connectedComponents as graphologyConnectedComponents } from "graphology-components";
import type { GraphNode, GraphEdge } from "../../kernel/types.js";
import type { AdjacencyMaps } from "./types.js";

// graphology-communities-louvain and graphology-metrics are CommonJS packages
// with a default-function export. Under Node16 resolution TypeScript binds the
// default import to the module namespace, so re-type each to the package's own
// default — the runtime value is the callable the ESM-interop layer provides.
const louvain = louvainImport as unknown as (typeof import("graphology-communities-louvain"))["default"];
const pagerank = pagerankImport as unknown as (typeof import("graphology-metrics/centrality/pagerank.js"))["default"];

// Louvain community detection (`clusters`). At current corpus size a resolution
// near 1.0 yields useful sub-communities; a partition whose modularity falls below
// the trust threshold is structurally weak (present but near-noise) and flagged so
// consumers know not to lean on it. A fixed seed keeps output deterministic across
// rebuilds (ADR-KI-0004). See RFC-KI-0014 for the two-corpus validation.
const LOUVAIN_RESOLUTION = 1.0;
const LOUVAIN_SEED = 42;
const MODULARITY_TRUST_THRESHOLD = 0.3;

// ── Adjacency-based analysis ────────────────────────────────────────────────

/**
 * Source docs with no inbound edges (nothing builds on them). Excludes the wiki
 * layer, matching `coverage`/`clusters` — wiki pages only ever emit outbound
 * `sources` edges, so every page would otherwise read as an orphan. `isolated`
 * separates a genuinely disconnected doc (no inbound AND no outbound) from a
 * connected leaf that merely lacks backlinks — e.g. a freshly authored,
 * forward-linked decision under the "no reverse-frontmatter churn" convention.
 */
export function orphans(
  nodes: Record<string, GraphNode>,
  adj: AdjacencyMaps,
): Array<GraphNode & { isolated: boolean }> {
  return Object.values(nodes)
    .filter(n => n.doc_type !== "wiki")
    .filter(n => (adj.reverse.get(n.id)?.length ?? 0) === 0)
    .map(n => ({ ...n, isolated: (adj.forward.get(n.id)?.length ?? 0) === 0 }));
}

/** Settled decisions (`settled`, from `graphStatuses`) that no wiki page cites. */
export function coverage(nodes: Record<string, GraphNode>, edges: GraphEdge[], settled: Set<string>): GraphNode[] {
  const wikiTargets = new Set<string>();
  for (const edge of edges) {
    const sourceNode = nodes[edge.source];
    if (sourceNode && sourceNode.doc_type === "wiki") {
      wikiTargets.add(edge.target);
    }
  }
  return Object.values(nodes).filter(
    n => n.doc_type !== "wiki" && settled.has(n.status ?? "") && !wikiTargets.has(n.id),
  );
}

// ── Graphology commodity layer (clusters / centrality / path / components) ───

/**
 * Deterministic PRNG (mulberry32) — pinned so Louvain output is stable across
 * rebuilds for a given graph.json (ADR-KI-0004 determinism).
 */
function seededRng(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Build an undirected, simple graphology Graph over the source (non-wiki) layer
 * and its non-derived edges (see `derived` note at the exclusion below) — the
 * substrate Louvain and PageRank run on. This is
 * the same node/edge selection the old connected-components `clusters` used. Nodes
 * and edges are inserted in a canonical sorted order and each undirected edge is
 * deduped by a sorted key, so the result is independent of graph.json ordering
 * (a determinism precondition Louvain is otherwise sensitive to).
 */
function buildSourceGraphology(
  nodes: Record<string, GraphNode>,
  edges: GraphEdge[],
  initiative?: string,
): UndirectedGraph {
  const sourceIds = new Set(
    Object.values(nodes)
      .filter(n => n.doc_type !== "wiki" && (!initiative || n.initiative === initiative))
      .map(n => n.id),
  );
  const g = new UndirectedGraph({ allowSelfLoops: false });
  for (const id of [...sourceIds].sort()) g.addNode(id);
  const pairs = new Set<string>();
  for (const edge of edges) {
    // Exclusion site 2 of 2 for `derived` (contract: GraphEdge.derived in kernel/types.ts).
    // Unconditional, unlike buildAdjacency's — this function takes no `edgeType`, so there is no
    // way for a caller to ask clusters/centrality/path/components to see derived edges. Community
    // detection over speculative edges would invent communities, so the asymmetry is deliberate.
    if (edge.derived || edge.source === edge.target) continue;
    if (!sourceIds.has(edge.source) || !sourceIds.has(edge.target)) continue;
    const [a, b] = edge.source < edge.target ? [edge.source, edge.target] : [edge.target, edge.source];
    pairs.add(`${a}\u0000${b}`);
  }
  for (const key of [...pairs].sort()) {
    const [a, b] = key.split("\u0000");
    g.mergeEdge(a, b);
  }
  return g;
}

/**
 * Connected components (size ≥ 3) over the source layer, delegated to
 * graphology-components over the same canonical `buildSourceGraphology` substrate
 * that clusters/centrality/path use (ADR-KI-0027: buy the commodity graph
 * primitives). Exposed as the `components` command for the rare "what is
 * reachable from what" read; `clusters` uses Louvain, which discriminates on this
 * related-dense graph where connected components collapse to a single giant
 * component. Output is sorted (members ascending, then components by size desc
 * with first-id tiebreak) for determinism (ADR-KI-0004), matching louvainClusters.
 */
export function connectedComponents(
  nodes: Record<string, GraphNode>,
  edges: GraphEdge[],
  initiative?: string,
): string[][] {
  const g = buildSourceGraphology(nodes, edges, initiative);
  if (g.order === 0) return [];
  return graphologyConnectedComponents(g)
    .filter(component => component.length >= 3)
    .map(component => component.sort())
    .sort((a, b) => b.length - a.length || (a[0] < b[0] ? -1 : 1));
}

export interface ClusterResult {
  resolution: number;
  modularity: number;
  trustworthy: boolean;
  communities: string[][];
}

/**
 * Louvain (modularity-maximizing) community detection. Replaces connected
 * components for `clusters`: on a `related`-dense graph, components sees one blob
 * while Louvain finds the sub-communities a consolidation scanner needs. Returns
 * the modularity so callers can judge whether the partition is trustworthy.
 */
export function louvainClusters(
  nodes: Record<string, GraphNode>,
  edges: GraphEdge[],
  initiative?: string,
): ClusterResult {
  const g = buildSourceGraphology(nodes, edges, initiative);
  if (g.order === 0) {
    return { resolution: LOUVAIN_RESOLUTION, modularity: 0, trustworthy: false, communities: [] };
  }
  const detailed = louvain.detailed(g, {
    resolution: LOUVAIN_RESOLUTION,
    rng: seededRng(LOUVAIN_SEED),
    randomWalk: false,
  });
  const byCommunity = new Map<number, string[]>();
  for (const [nodeId, community] of Object.entries(detailed.communities)) {
    const list = byCommunity.get(community) ?? [];
    list.push(nodeId);
    byCommunity.set(community, list);
  }
  // Size ≥ 3 matches the old `clusters` contract (consolidation candidates need a
  // real group). Communities and members are sorted for deterministic output.
  const communities = [...byCommunity.values()]
    .filter(c => c.length >= 3)
    .map(c => c.sort())
    .sort((a, b) => b.length - a.length || (a[0] < b[0] ? -1 : 1));
  return {
    resolution: LOUVAIN_RESOLUTION,
    modularity: detailed.modularity,
    trustworthy: detailed.modularity >= MODULARITY_TRUST_THRESHOLD,
    communities,
  };
}

export interface CentralityEntry {
  id: string;
  title?: string;
  doc_type?: string;
  score: number;
}

/**
 * PageRank over the source layer — surfaces load-bearing ("keystone") decisions
 * and evidence. Ranked high → low, ties broken by id for determinism.
 */
export function centrality(
  nodes: Record<string, GraphNode>,
  edges: GraphEdge[],
  initiative?: string,
): CentralityEntry[] {
  const g = buildSourceGraphology(nodes, edges, initiative);
  if (g.order === 0) return [];
  const scores = pagerank(g) as Record<string, number>;
  return Object.entries(scores)
    .map(([id, score]) => ({ id, title: nodes[id]?.title, doc_type: nodes[id]?.doc_type, score }))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}

/**
 * Shortest path between two source docs — "why/how are these related". Operates
 * on the source layer only (excludes the wiki routing layer), consistent with
 * clusters/centrality; a wiki endpoint yields null.
 */
export function shortestPath(
  nodes: Record<string, GraphNode>,
  edges: GraphEdge[],
  fromId: string,
  toId: string,
): Array<{ id: string; title?: string; doc_type?: string }> | null {
  const g = buildSourceGraphology(nodes, edges);
  if (!g.hasNode(fromId) || !g.hasNode(toId)) return null;
  const path = bidirectional(g, fromId, toId);
  if (!path) return null;
  return path.map(id => ({ id, title: nodes[id]?.title, doc_type: nodes[id]?.doc_type }));
}

export function contradictions(
  nodes: Record<string, GraphNode>,
  edges: GraphEdge[],
  statuses: Pick<GraphStatuses, "settled" | "retired">,
  initiative?: string,
): [string, string][] {
  const pairs: [string, string][] = [];
  const seen = new Set<string>();

  // Reciprocal `related` links produce two edges for the same doc pair, so
  // dedupe on the resolved (accepted, conflicting) pair.
  const push = (acceptedId: string, conflictingId: string) => {
    const key = `${acceptedId}::${conflictingId}`;
    if (seen.has(key)) return;
    seen.add(key);
    pairs.push([acceptedId, conflictingId]);
  };

  for (const edge of edges) {
    if (edge.type !== "related") continue;
    const a = nodes[edge.source];
    const b = nodes[edge.target];
    if (!a || !b) continue;
    if (a.doc_type === "wiki" || b.doc_type === "wiki") continue;
    // D2: `related` and `evidence` merge into one untyped `links` list, and flat
    // entries are materialized as `related`. Evidence edges were never in this
    // pool (they carried type "evidence"); re-exclude them by EITHER endpoint's
    // doc_type so the merge does not start emitting evidence-contradicts pairs in
    // either direction.
    if (a.doc_type === "evidence" || b.doc_type === "evidence") continue;
    if (initiative && a.initiative !== initiative && b.initiative !== initiative) continue;

    if (statuses.settled.has(a.status ?? "") && statuses.retired.has(b.status ?? "")) {
      push(a.id, b.id);
    } else if (statuses.settled.has(b.status ?? "") && statuses.retired.has(a.status ?? "")) {
      push(b.id, a.id);
    }
  }

  return pairs;
}
