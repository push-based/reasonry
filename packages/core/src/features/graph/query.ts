/**
 * Graph query dispatch — the one entry point every graph command routes through.
 *
 * Each case delegates to a dedicated module (traverse / analyse / derive / viz /
 * store) and shapes the result; nothing but argument checking and result shaping
 * lives here.
 */

import type { GraphNode } from "../../kernel/types.js";
import type { Engine } from "../../kernel/engine.js";
import type { GraphQueryOptions, GraphQueryResult } from "./types.js";
import { loadGraph, checkStatus } from "./store.js";
import { buildAdjacency, ancestors, descendants, impact } from "./traverse.js";
import {
  orphans,
  coverage,
  connectedComponents,
  louvainClusters,
  centrality,
  shortestPath,
  contradictions,
} from "./analyse.js";
import { blockedDocs, gatingDocs } from "./derive.js";
import { graphStatuses, isLive, statusNames, typeBlock } from "../../kernel/config/types.js";
import { viz } from "./viz.js";

function nodeToResult(n: GraphNode) {
  return { id: n.id, title: n.title, doc_type: n.doc_type, status: n.status, path: n.path };
}

export async function graphCore(engine: Engine, command: string, opts?: GraphQueryOptions): Promise<GraphQueryResult> {
  const graphPath = opts?.graphPath ?? engine.graphPath;
  const graph = loadGraph(graphPath);
  const edgeTypeFilter = opts?.edgeType;
  const adj = buildAdjacency(graph.edges, edgeTypeFilter);
  const nodeId = opts?.id ?? null;
  const initiativeFilter = opts?.initiative;

  function requireId(): string {
    if (!nodeId) throw new Error(`"id" is required for command "${command}"`);
    return nodeId;
  }
  function requireNodeExists(id: string): void {
    if (!graph.nodes[id]) throw new Error(`Node ${id} not found in graph`);
  }
  function filterByInitiative<T extends { id: string }>(nodes: T[]): T[] {
    if (!initiativeFilter) return nodes;
    return nodes.filter(n => graph.nodes[n.id]?.initiative === initiativeFilter);
  }

  switch (command) {
    case "ancestors": {
      const id = requireId();
      requireNodeExists(id);
      return {
        command,
        nodes: filterByInitiative(
          ancestors(id, adj, opts?.depth).map(nid =>
            nodeToResult(graph.nodes[nid] ?? { id: nid, title: "", doc_type: "unknown", path: "" }),
          ),
        ),
      };
    }
    case "descendants": {
      const id = requireId();
      requireNodeExists(id);
      return {
        command,
        nodes: filterByInitiative(
          descendants(id, adj, opts?.depth).map(nid =>
            nodeToResult(graph.nodes[nid] ?? { id: nid, title: "", doc_type: "unknown", path: "" }),
          ),
        ),
      };
    }
    case "impact": {
      const id = requireId();
      requireNodeExists(id);
      return {
        command,
        nodes: filterByInitiative(
          impact(id, adj, opts?.depth).map(nid =>
            nodeToResult(graph.nodes[nid] ?? { id: nid, title: "", doc_type: "unknown", path: "" }),
          ),
        ),
      };
    }
    case "orphans":
      return {
        command,
        nodes: filterByInitiative(orphans(graph.nodes, adj)).map(n => ({ ...nodeToResult(n), isolated: n.isolated })),
      };
    case "coverage":
      return {
        command,
        nodes: filterByInitiative(
          coverage(graph.nodes, graph.edges, graphStatuses(engine.config).settled).map(nodeToResult),
        ),
      };
    case "clusters": {
      const result = louvainClusters(graph.nodes, graph.edges, initiativeFilter);
      // Clusters without a decision (decision 44): documents of one type, in live statuses,
      // that no document of another type in the given statuses joins.
      const { type, withoutType } = opts ?? {};
      if (withoutType && !type) throw new Error('"type" is required with "without_type"');
      for (const t of [type, withoutType]) {
        if (t && !typeBlock(engine.config, t)) throw new Error(`Unknown type "${t}"`);
      }
      const blocking = new Set(
        opts?.withoutStatus ??
          (withoutType
            ? statusNames(engine.config, withoutType).filter(s => isLive(engine.config, withoutType, s))
            : []),
      );
      const qualifies = (group: string[]) => {
        const docs = group.map(id => graph.nodes[id]).filter(Boolean);
        const members = docs.filter(n => n.doc_type === type && isLive(engine.config, n.doc_type, n.status ?? ""));
        return members.length >= 2 && !docs.some(n => n.doc_type === withoutType && blocking.has(n.status ?? ""));
      };
      if (type) result.communities = result.communities.filter(qualifies);
      return {
        command: "clusters",
        algorithm: "louvain",
        resolution: result.resolution,
        modularity: Number(result.modularity.toFixed(4)),
        trustworthy: result.trustworthy,
        clusters: result.communities.map(group => ({
          size: group.length,
          nodes: group.map(id => ({ id, title: graph.nodes[id]?.title })),
        })),
      };
    }
    case "components": {
      const groups = connectedComponents(graph.nodes, graph.edges, initiativeFilter);
      return {
        command: "components",
        components: groups.map(group => ({
          size: group.length,
          nodes: group.map(id => ({ id, title: graph.nodes[id]?.title })),
        })),
      };
    }
    case "centrality": {
      return {
        command: "centrality",
        algorithm: "pagerank",
        ranked: centrality(graph.nodes, graph.edges, initiativeFilter),
      };
    }
    case "path": {
      const from = requireId();
      requireNodeExists(from);
      const to = opts?.target;
      if (!to) throw new Error(`"target" is required for command "path"`);
      requireNodeExists(to);
      const p = shortestPath(graph.nodes, graph.edges, from, to);
      return { command: "path", from, to, length: p ? p.length - 1 : null, path: p };
    }
    case "contradictions": {
      const pairs = contradictions(graph.nodes, graph.edges, graphStatuses(engine.config), initiativeFilter);
      return {
        command: "contradictions",
        pairs: pairs.map(([a, b]) => ({
          accepted: { id: a, title: graph.nodes[a]?.title },
          conflicting: { id: b, title: graph.nodes[b]?.title, status: graph.nodes[b]?.status },
        })),
      };
    }
    case "blocked": {
      return { command: "blocked", blocked: blockedDocs(graph.nodes, graph.edges, initiativeFilter) };
    }
    case "gating": {
      return { command: "gating", gating: gatingDocs(graph.nodes, graph.edges, initiativeFilter) };
    }
    case "viz": {
      if (nodeId) requireNodeExists(nodeId);
      const vizAdj = buildAdjacency(graph.edges);
      const depth = opts?.depth ?? 2;
      const fmt = opts?.vizFormat ?? "mermaid";
      return { command: "viz", diagram: viz(nodeId, graph.nodes, graph.edges, depth, fmt, vizAdj), format: fmt };
    }
    case "status": {
      const { fresh, changed } = await checkStatus(engine, graphPath, graph.meta);
      return { command: "status", fresh, builtAt: graph.meta.built_at, changedFiles: changed };
    }
    default:
      throw new Error(`Unknown graph command: ${command}`);
  }
}

export async function queryGraph(
  engine: Engine,
  command: string,
  opts: Omit<GraphQueryOptions, "vizFormat">,
): Promise<GraphQueryResult> {
  return graphCore(engine, command, { ...opts, graphPath: opts.graphPath ?? engine.graphPath });
}
