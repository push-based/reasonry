import { z } from "zod";
import { defineTool, type ToolDef, type ToolResult } from "../tool-types.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { queryGraph } from "@docs-mcp/core/features/graph/query.js";
import { loadGraph } from "@docs-mcp/core/features/graph/store.js";
import { graphWidget } from "../ui/graph-widget.js";

/**
 * The documents a result names and the edges between them, for the widget. The text result holds
 * no edges. Claude Code drops a result's `_meta` before a widget sees it, so the view rides in
 * `structuredContent` next to the result the text serializes.
 */
function graphView(
  engine: Engine,
  result: unknown,
  args: { command: string; id?: string; target?: string; edgeType?: string },
) {
  const graph = loadGraph(engine.graphPath);
  const ids = new Set<string>();
  const note = (value: unknown) => {
    if (typeof value === "string" && Object.hasOwn(graph.nodes, value)) ids.add(value);
  };
  JSON.stringify(result, (_key, value: unknown) => (note(value), value));
  note(args.id);
  note(args.target);
  // Same rule as the traversals: derived edges only when asked for or when the command reports them.
  const withDerived = args.command === "blocked" || args.command === "gating";
  return {
    nodes: [...ids].map(id => {
      const { doc_type, title, status, initiative, summary, tags, path } = graph.nodes[id];
      return { id, doc_type, title, status, initiative, summary, tags, path };
    }),
    edges: graph.edges
      .filter(e => ids.has(e.source) && ids.has(e.target))
      .filter(e => (args.edgeType ? e.type === args.edgeType : withDerived || !e.derived))
      .map(({ source, target, type }) => ({ source, target, type })),
  };
}

export function queryGraphTool(engine: Engine): ToolDef {
  return defineTool({
    name: "query_graph",
    description:
      "Query the knowledge graph. Commands: ancestors (what a doc builds on), descendants (everything that builds on it, transitively), impact (what builds on it within a bounded depth), blocked (documents in their initial status gated on an ADR still in its initial status), gating (which unsettled ADRs unblock the most work once settled, ranked by fan-out), orphans (source docs with no inbound edges; each flagged isolated if it also has no outbound), coverage, clusters (Louvain sub-communities of ≥3 source docs, with a modularity score and trustworthy flag; with type, only clusters holding ≥2 docs of that type in a live status, and with without_type, only those holding no doc of that type in without_status — evidence that converges without a decision), components (raw connected components of ≥3 docs), centrality (source docs ranked by PageRank — keystone decisions/evidence), path (shortest path between id and target), contradictions, status. Optional edgeType narrows traversal to one link type (e.g. succeeded_by, resolves, refined_by). Note: machine-synthesized edges (the heuristic blocked_by class) are excluded from every command above except blocked/gating, which exist to report them — so an absent path or dependency may be synthesized rather than nonexistent. Pass edgeType to bring them into a traversal.",
    annotations: { readOnlyHint: true, idempotentHint: true },
    ui: { resourceUri: "ui://docs-mcp/query-graph", html: graphWidget },
    schema: {
      command: z
        .enum([
          "ancestors",
          "descendants",
          "impact",
          "blocked",
          "gating",
          "orphans",
          "coverage",
          "clusters",
          "components",
          "centrality",
          "path",
          "contradictions",
          "status",
        ])
        .describe("Graph query command"),
      id: z.string().optional().describe("Node ID (required for ancestors/descendants/impact/path)"),
      target: z.string().optional().describe("Second node ID (required for path: shortest path from id → target)"),
      depth: z.number().optional().describe("Traversal depth limit (overrides impact's default depth)"),
      initiative: z.string().optional().describe("Filter results by initiative slug"),
      type: z
        .string()
        .optional()
        .describe("clusters: a document type, such as evidence, whose live documents the cluster must hold"),
      without_type: z
        .string()
        .optional()
        .describe("clusters: a document type, such as adr, that the cluster must not hold in without_status"),
      without_status: z
        .array(z.string())
        .optional()
        .describe("clusters: statuses of without_type that disqualify a cluster. Default: its live statuses"),
      edgeType: z
        .string()
        .optional()
        .describe(
          "Restrict traversal to a single link type (e.g. succeeded_by, resolves, refined_by, blocked_by). Also the only way to see machine-synthesized edges in a traversal: they are excluded by default, and naming their type includes them. Ignored by clusters/centrality/path/components, which never traverse synthesized edges.",
        ),
    },
    handler: async args => {
      try {
        const result = await queryGraph(engine, args.command, {
          id: args.id,
          target: args.target,
          depth: args.depth,
          initiative: args.initiative,
          edgeType: args.edgeType,
          type: args.type,
          withoutType: args.without_type,
          withoutStatus: args.without_status,
        });
        const text: ToolResult = { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
        // The view is for the widget only: if it fails, the query still answers with its text.
        try {
          return { ...text, structuredContent: { ...result, graph_view: graphView(engine, result, args) } };
        } catch {
          return text;
        }
      } catch (err) {
        return { content: [{ type: "text", text: `Graph query error: ${(err as Error).message}` }], isError: true };
      }
    },
  });
}
