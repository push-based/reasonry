/**
 * Graph query surface types — the option bag every command accepts and the
 * discriminated result union every command returns.
 */

/** Forward/reverse neighbour lists, built once per query from the stored edges. */
export interface AdjacencyMaps {
  forward: Map<string, string[]>;
  reverse: Map<string, string[]>;
}

export interface GraphQueryOptions {
  id?: string;
  target?: string;
  edgeType?: string;
  depth?: number;
  initiative?: string;
  vizFormat?: "mermaid" | "dot";
  graphPath?: string;
  /** `clusters`: keep the clusters with at least 2 documents of this type in a live status. */
  type?: string;
  /** `clusters`: drop the clusters that hold a document of this type in `withoutStatus`. */
  withoutType?: string;
  /** Statuses of `withoutType` that disqualify a cluster. Default: its live statuses. */
  withoutStatus?: string[];
}

export type GraphQueryResult =
  | {
      command: string;
      nodes: Array<{ id: string; title: string; doc_type: string; status?: string; path: string; isolated?: boolean }>;
    }
  | {
      command: "clusters";
      algorithm: "louvain";
      resolution: number;
      modularity: number;
      trustworthy: boolean;
      clusters: Array<{ size: number; nodes: Array<{ id: string; title?: string }> }>;
    }
  | { command: "components"; components: Array<{ size: number; nodes: Array<{ id: string; title?: string }> }> }
  | {
      command: "centrality";
      algorithm: "pagerank";
      ranked: Array<{ id: string; title?: string; doc_type?: string; score: number }>;
    }
  | {
      command: "path";
      from: string;
      to: string;
      length: number | null;
      path: Array<{ id: string; title?: string; doc_type?: string }> | null;
    }
  | {
      command: "contradictions";
      pairs: Array<{
        accepted: { id: string; title?: string };
        conflicting: { id: string; title?: string; status?: string };
      }>;
    }
  | {
      command: "blocked";
      blocked: Array<{
        id: string;
        title?: string;
        status?: string;
        doc_type?: string;
        gated_by: Array<{ id: string; title?: string; status?: string }>;
      }>;
    }
  | {
      command: "gating";
      gating: Array<{ id: string; title?: string; status?: string; blocks_count: number; blocks: string[] }>;
    }
  | { command: "viz"; diagram: string; format: string }
  | { command: "status"; fresh: boolean; builtAt: string; changedFiles: string[] };
