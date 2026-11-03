/**
 * On-disk graph.json edge-encoding version, and the gate every reader shares.
 */

import type { GraphMeta } from "../../kernel/types.js";

/**
 * Version of the on-disk graph.json *edge encoding*, stamped into `meta.schema_version`
 * on every build and checked by every reader.
 *
 * This is not a cosmetic file-format marker. It exists because the stored edge tuples
 * changed meaning:
 *
 *   v1 (implicit — no stamp)  `refined_by` was stored as authored, loser-side
 *                             (refined -> refiner), and `buildAdjacency` re-oriented it
 *                             at query time via an INVERSE_LINK_TYPES flip.
 *   v2                        `extractEdges` emits it PRE-FLIPPED (refiner -> refined)
 *                             and `buildAdjacency` reorients nothing.
 *
 * So a v1 file read by a v2 engine traverses every `refined_by` edge BACKWARDS, and
 * does it silently: same node ids, same edge count, plausible-looking answer, wrong
 * direction. The only safe response is to refuse the file. Bump this constant whenever
 * the meaning of a stored edge changes — not when query code changes.
 */
export const GRAPH_SCHEMA_VERSION = 2;

/**
 * Refuse a graph.json this engine cannot read correctly. Exported so every reader of
 * the file (not just `graphCore`) can share one gate and one message.
 */
export function assertGraphSchemaVersion(meta: GraphMeta | undefined, path: string): void {
  const stored = meta?.schema_version;
  if (typeof stored !== "number" || !Number.isInteger(stored)) {
    throw new Error(
      `graph.json at ${path} carries no schema version, so it predates schema v${GRAPH_SCHEMA_VERSION} ` +
        `and its stored edge directions are stale (refined_by is now stored pre-flipped). ` +
        `Traversing it would silently return backwards results. rebuild_graph required.`,
    );
  }
  if (stored < GRAPH_SCHEMA_VERSION) {
    throw new Error(
      `graph.json at ${path} was built at schema v${stored}; this engine reads v${GRAPH_SCHEMA_VERSION}. ` +
        `The stored edge directions changed between them, so traversing it would silently return ` +
        `backwards results. rebuild_graph required.`,
    );
  }
  if (stored > GRAPH_SCHEMA_VERSION) {
    throw new Error(
      `graph.json at ${path} was built at schema v${stored}, which is newer than this engine's ` +
        `v${GRAPH_SCHEMA_VERSION}. Its edge encoding is unknown here. Upgrade the engine, or ` +
        `rebuild_graph with this one.`,
    );
  }
}
