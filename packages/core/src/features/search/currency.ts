/**
 * Supersession-chain resolution — annotating a stale hit with its live replacement.
 */

import type { DocumentEntry } from "../documents/store.js";

/**
 * Follow a superseded/archived document's `succeeded_by` chain to its current
 * replacement id. Returns null when the doc is current, unknown, or records no
 * replacement. Cycle-guarded so a mutual supersession can't loop forever.
 *
 * `succeeded_by` is a list (partial supersession can name several successors), but a
 * "current id" annotation is necessarily singular, so the first entry is followed.
 */
export function resolveCurrentId(startId: string, docsById: Map<string, DocumentEntry>): string | null {
  const start = docsById.get(startId);
  if (!start) return null;
  const isStale = (s: string): boolean => s === "superseded" || s === "archived";
  const firstSuccessor = (d: DocumentEntry): string | undefined => d.succeeded_by[0];
  if (!isStale(start.status) || !firstSuccessor(start)) return null;

  const visited = new Set<string>([startId]);
  let currentId = firstSuccessor(start)!;
  while (true) {
    const next = docsById.get(currentId);
    if (!next) break; // replacement outside the corpus — return it as-is
    if (!isStale(next.status)) break; // reached a current doc — return it
    if (visited.has(next.id)) break; // cycle — return the member we landed on
    if (!firstSuccessor(next)) return null; // dead-end on a doc that is itself still stale, so
    // there is no known current replacement to point to
    visited.add(next.id);
    currentId = firstSuccessor(next)!;
  }
  return currentId === startId ? null : currentId;
}
