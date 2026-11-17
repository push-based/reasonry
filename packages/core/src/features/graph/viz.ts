/**
 * Diagram rendering — a depth-limited neighbourhood (or the whole graph) as
 * Mermaid flowchart or Graphviz DOT.
 */

import type { GraphNode, GraphEdge } from "../../kernel/types.js";
import type { AdjacencyMaps } from "./types.js";

/** Undirected depth-limited walk — a diagram shows both what a doc builds on and what builds on it. */
function bfsDepthLimited(startId: string, adj: AdjacencyMaps, maxDepth: number): Set<string> {
  const visited = new Set<string>();
  const queue: Array<{ id: string; depth: number }> = [{ id: startId, depth: 0 }];
  visited.add(startId);

  while (queue.length > 0) {
    const { id, depth } = queue.shift()!;
    if (depth >= maxDepth) continue;

    for (const neighbor of adj.forward.get(id) ?? []) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push({ id: neighbor, depth: depth + 1 });
      }
    }
    for (const neighbor of adj.reverse.get(id) ?? []) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push({ id: neighbor, depth: depth + 1 });
      }
    }
  }

  return visited;
}

function mermaidShape(id: string, title: string, docType: string): string {
  const label = `${id}\\n${title}`;
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "_");
  switch (docType) {
    case "decision":
      return `  ${safeId}["${label}"]`;
    case "question":
      return `  ${safeId}("${label}")`;
    case "evidence":
      return `  ${safeId}(["${label}"])`;
    case "wiki":
      return `  ${safeId}{{"${label}"}}`;
    case "charter":
    case "context":
    case "plan":
      return `  ${safeId}[/"${label}"/]`;
    default:
      return `  ${safeId}["${label}"]`;
  }
}

function dotShape(docType: string): string {
  switch (docType) {
    case "decision":
      return "box";
    case "question":
      return "ellipse";
    case "evidence":
      return "oval";
    case "wiki":
      return "hexagon";
    case "charter":
    case "context":
    case "plan":
      return "parallelogram";
    default:
      return "box";
  }
}

export function viz(
  id: string | null,
  nodes: Record<string, GraphNode>,
  edges: GraphEdge[],
  depth: number,
  format: "mermaid" | "dot",
  adj: AdjacencyMaps,
): string {
  let subgraphIds: Set<string>;
  if (id) {
    subgraphIds = bfsDepthLimited(id, adj, depth);
  } else {
    subgraphIds = new Set(Object.keys(nodes));
  }

  // Exclude derived edges from the drawing, as the node-selection traversal already does —
  // otherwise the diagram shows an edge the traversal that picked its endpoints hid.
  const subEdges = edges.filter(e => !e.derived && subgraphIds.has(e.source) && subgraphIds.has(e.target));

  if (format === "dot") {
    const lines: string[] = ["digraph G {", "  rankdir=LR;"];
    for (const nid of subgraphIds) {
      const n = nodes[nid];
      if (!n) continue;
      const safeId = nid.replace(/[^a-zA-Z0-9_]/g, "_");
      const shape = dotShape(n.doc_type);
      lines.push(`  ${safeId} [label="${n.id}\\n${n.title}", shape=${shape}];`);
    }
    for (const e of subEdges) {
      const src = e.source.replace(/[^a-zA-Z0-9_]/g, "_");
      const tgt = e.target.replace(/[^a-zA-Z0-9_]/g, "_");
      lines.push(`  ${src} -> ${tgt} [label="${e.type}"];`);
    }
    lines.push("}");
    return lines.join("\n");
  }

  const lines: string[] = ["flowchart LR"];
  for (const nid of subgraphIds) {
    const n = nodes[nid];
    if (!n) continue;
    lines.push(mermaidShape(n.id, n.title, n.doc_type));
  }
  for (const e of subEdges) {
    const src = e.source.replace(/[^a-zA-Z0-9_-]/g, "_");
    const tgt = e.target.replace(/[^a-zA-Z0-9_-]/g, "_");
    lines.push(`  ${src} -->|${e.type}| ${tgt}`);
  }
  return lines.join("\n");
}
