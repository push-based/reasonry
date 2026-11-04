/**
 * Derived `blocked_by` edges — dependency structure the authors did not write,
 * synthesized from status plus authored dependency edges — and the two read
 * commands that report them.
 */

import type { GraphNode, GraphEdge } from "../../kernel/types.js";

// Status taxonomy for derived dependency edges.
// ponytail: the role statuses by name (the preset's initial ADR and RFC statuses). A
// workspace that renames them loses blocked-edge derivation; pass the type blocks in when
// one does.
const IN_PROGRESS_STATUSES = new Set(["open", "draft"]);
const GATING_STATUSES = new Set(["draft"]); // a decision not yet ratified
const BLOCKABLE_TYPES = new Set(["adr", "rfc", "report"]);
// Dependency signal for auto-derivation (feeds deriveBlockedEdges). `related` is the
// only member: `depends_on` was a link-map sub-key, and with the flat `links` list
// there is no field that can produce one — extractEdges emits `related`, `supersedes`,
// `resolves`, `refined_by` and `sources`, and nothing else. Keeping the retired type
// here would only have suggested a signal the builder can no longer supply.
const DEP_EDGE_TYPES = new Set(["related"]);

/**
 * Derived "blocked_by": an in-progress decision-track doc whose progression is
 * gated on a not-yet-accepted ADR it links to (via a `related` edge — see
 * DEP_EDGE_TYPES). Computed from status + dependency edges; not authored.
 */
export function deriveBlockedEdges(nodes: Record<string, GraphNode>, edges: GraphEdge[]): GraphEdge[] {
  const neighbors = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (!neighbors.has(a)) neighbors.set(a, new Set());
    neighbors.get(a)!.add(b);
  };
  for (const e of edges) {
    if (!DEP_EDGE_TYPES.has(e.type)) continue;
    // D2 (same rationale as contradictions): keep evidence out of the dependency
    // pool now that flat `links` entries are materialized as `related`. Nothing is
    // lost by dropping the symmetric reverse too — evidence is not in
    // BLOCKABLE_TYPES, so it can never be the blocked end either.
    if (nodes[e.target]?.doc_type === "evidence") continue;
    link(e.source, e.target);
    if (e.type === "related") link(e.target, e.source); // `related` is symmetric
  }
  const derived: GraphEdge[] = [];
  const seen = new Set<string>();
  for (const [id, node] of Object.entries(nodes)) {
    if (!node.status || !IN_PROGRESS_STATUSES.has(node.status)) continue;
    if (!BLOCKABLE_TYPES.has(node.doc_type)) continue;
    for (const other of neighbors.get(id) ?? []) {
      const t = nodes[other];
      if (!t || other === id) continue;
      if (t.doc_type === "adr" && t.status && GATING_STATUSES.has(t.status)) {
        const key = `${id}::${other}`;
        if (seen.has(key)) continue;
        seen.add(key);
        derived.push({ source: id, target: other, type: "blocked_by", derived: true });
      }
    }
  }
  return derived;
}

/** Read derived blocked_by edges, grouped by the blocked doc. */
export function blockedDocs(nodes: Record<string, GraphNode>, edges: GraphEdge[], initiative?: string) {
  const groups = new Map<string, Set<string>>();
  for (const e of edges) {
    if (e.type !== "blocked_by") continue;
    const src = nodes[e.source];
    if (initiative && src && src.initiative !== initiative) continue;
    if (!groups.has(e.source)) groups.set(e.source, new Set());
    groups.get(e.source)!.add(e.target);
  }
  return [...groups.entries()].map(([id, gates]) => ({
    id,
    title: nodes[id]?.title,
    status: nodes[id]?.status,
    doc_type: nodes[id]?.doc_type,
    gated_by: [...gates].map(g => ({ id: g, title: nodes[g]?.title, status: nodes[g]?.status })),
  }));
}

/**
 * Rollup of blocked_by edges grouped by the GATING doc: which not-yet-accepted
 * ADR, if accepted, unblocks the most in-progress work. Sorted by fan-out.
 */
export function gatingDocs(nodes: Record<string, GraphNode>, edges: GraphEdge[], initiative?: string) {
  const groups = new Map<string, Set<string>>();
  for (const e of edges) {
    if (e.type !== "blocked_by") continue;
    const src = nodes[e.source];
    if (initiative && src && src.initiative !== initiative) continue;
    if (!groups.has(e.target)) groups.set(e.target, new Set());
    groups.get(e.target)!.add(e.source);
  }
  return [...groups.entries()]
    .map(([id, blocked]) => ({
      id,
      title: nodes[id]?.title,
      status: nodes[id]?.status,
      blocks_count: blocked.size,
      blocks: [...blocked],
    }))
    .sort((a, b) => b.blocks_count - a.blocks_count);
}
