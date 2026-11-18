import { z } from "zod";
import { defineTool, type ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { queryGraph } from "@push-based/wikiphant-core/features/graph/query.js";

export function queryGraphTool(engine: Engine): ToolDef {
  return defineTool({
    name: "query_graph",
    description:
      "Query the knowledge graph. Commands: ancestors (what a doc builds on), descendants (everything that builds on it, transitively), impact (what builds on it within a bounded depth), blocked (documents in their initial status gated on a decision still in its initial status), gating (which unsettled decisions unblock the most work once settled, ranked by fan-out), orphans (source docs with no inbound edges; each flagged isolated if it also has no outbound), coverage, clusters (Louvain sub-communities of ≥3 source docs, with a modularity score and trustworthy flag; with type, only clusters holding ≥2 docs of that type in a live status, and with without_type, only those holding no doc of that type in without_status — evidence that converges without a decision), components (raw connected components of ≥3 docs), centrality (source docs ranked by PageRank — keystone decisions/evidence), path (shortest path between id and target), contradictions, status. Optional edgeType narrows traversal to one link type (e.g. supersedes, resolves, refined_by). Note: machine-synthesized edges (the heuristic blocked_by class) are excluded from every command above except blocked/gating, which exist to report them — so an absent path or dependency may be synthesized rather than nonexistent. Pass edgeType to bring them into a traversal.",
    annotations: { readOnlyHint: true, idempotentHint: true },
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
        .describe("clusters: a document type, such as decision, that the cluster must not hold in without_status"),
      without_status: z
        .array(z.string())
        .optional()
        .describe("clusters: statuses of without_type that disqualify a cluster. Default: its live statuses"),
      edgeType: z
        .string()
        .optional()
        .describe(
          "Restrict traversal to a single link type (e.g. supersedes, resolves, refined_by, blocked_by). Also the only way to see machine-synthesized edges in a traversal: they are excluded by default, and naming their type includes them. Ignored by clusters/centrality/path/components, which never traverse synthesized edges.",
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
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        return { content: [{ type: "text", text: `Graph query error: ${(err as Error).message}` }], isError: true };
      }
    },
  });
}
