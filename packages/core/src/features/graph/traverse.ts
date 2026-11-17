/**
 * Adjacency construction and breadth-first traversal over the stored edges.
 *
 * Edges point from the declaring document to its target (a new decision `supersedes`
 * the old one, a decision cites `evidence`), so forward = what a doc builds on
 * (ancestors) and reverse = what builds on the doc (descendants, impact).
 */

import type { GraphEdge } from "../../kernel/types.js";
import type { AdjacencyMaps } from "./types.js";

// `impact` = direct dependents (what builds on a doc, one hop); `descendants` =
// the full transitive closure. The default depth differentiates the two, which
// were previously byte-identical (EVID-KI-0009 item 1). Depth 1 is deliberate:
// on the `related`-dense corpus a hub reaches ~90% of nodes by depth 2 and the
// whole graph by depth 3 (Q-KI-0014 measurement), so only depth 1 yields a
// bounded, signal-bearing set. Callers override with an explicit `depth`.
const IMPACT_DEFAULT_DEPTH = 1;

export function buildAdjacency(edges: GraphEdge[], edgeType?: string): AdjacencyMaps {
  const forward = new Map<string, string[]>();
  const reverse = new Map<string, string[]>();

  for (const edge of edges) {
    // Exclusion site 1 of 2 for `derived` (see GraphEdge.derived in kernel/types.ts for the full
    // contract). Derived edges — the heuristic `blocked_by` class — are dense and speculative, so
    // they stay out of generic traversal or they swamp authored structure.
    //
    // The `edgeType` branch is an intentional escape hatch, and it is total: asking for a type by
    // name returns derived edges of that type. That is what makes `impact(edgeType: "blocked_by")`
    // work at all. Exclusion site 2 (buildSourceGraphology, in analyse.ts) has no equivalent — it
    // takes no edgeType and always drops derived edges. Do not "unify" the two without deciding
    // which semantics you want; they differ deliberately.
    if (edgeType) {
      if (edge.type !== edgeType) continue;
    } else if (edge.derived) continue;
    // No direction fix-up here. Every edge reaches this point already oriented
    // "source builds on target" — extractEdges is the single place that knows
    // which frontmatter fields are authored loser-side (`succeeded_by`,
    // `refined_by`) and it emits those pre-flipped.
    const { source, target } = edge;
    if (!forward.has(source)) forward.set(source, []);
    forward.get(source)!.push(target);
    if (!reverse.has(target)) reverse.set(target, []);
    reverse.get(target)!.push(source);
  }

  return { forward, reverse };
}

function bfs(startId: string, adjacency: Map<string, string[]>, maxDepth = Infinity): string[] {
  const visited = new Set<string>();
  const queue: Array<{ id: string; depth: number }> = [{ id: startId, depth: 0 }];
  visited.add(startId);

  while (queue.length > 0) {
    const { id, depth } = queue.shift()!;
    if (depth >= maxDepth) continue;
    for (const neighbor of adjacency.get(id) ?? []) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push({ id: neighbor, depth: depth + 1 });
      }
    }
  }

  visited.delete(startId);
  return [...visited];
}

export function ancestors(id: string, adj: AdjacencyMaps, maxDepth?: number): string[] {
  return bfs(id, adj.forward, maxDepth);
}

export function descendants(id: string, adj: AdjacencyMaps, maxDepth?: number): string[] {
  return bfs(id, adj.reverse, maxDepth);
}

export function impact(id: string, adj: AdjacencyMaps, maxDepth: number = IMPACT_DEFAULT_DEPTH): string[] {
  return bfs(id, adj.reverse, maxDepth);
}
