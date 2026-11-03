/**
 * The one sanctioned barrel in this repo — and the reason it exists.
 *
 * House rule everywhere else: no barrels, import the module you mean by its explicit
 * relative path. That rule protects against accidental coupling. This file is the
 * deliberate exception, and it buys something the rule cannot: a SWAP POINT.
 *
 * `snapshot-harness.ts` is the instrument that proves a refactor was behaviour-neutral.
 * It only proves that if the IDENTICAL harness body can run against BOTH trees — the
 * one before the move and the one after. Every engine import the harness needs is
 * therefore funnelled through this single file. To capture a baseline from a
 * differently-organised tree (the pre-refactor `packages/mcp/src/{lib,engine}/` layout, or
 * whatever comes after the next library swap), re-point the paths below and change
 * nothing else. Without it, re-pointing means editing the harness itself, and a harness
 * you edited between the two runs is not evidence of anything.
 *
 * Two constraints keep this from decaying into a general-purpose barrel:
 *   1. Only entry points `captureSnapshot()` actually calls appear here. Nothing is
 *      added "while we're at it" — an unused export is a coupling nobody needs.
 *   2. Nothing else in the repo may import from this file. It is harness-private.
 *
 * Everything re-exported here is READ-ONLY: no mutation path (mint, scaffold,
 * transition, recover, report_issue) is reachable through this surface, so the harness
 * cannot write to the corpus it is measuring. `buildGraphCore` is the pure builder that
 * RETURNS a graph; `rebuildGraph`, which writes graph.json, is deliberately absent.
 */

import { buildGraphCore } from "@docs-mcp/core/features/graph/build.js";
import { graphCore } from "@docs-mcp/core/features/graph/query.js";
import { validate } from "@docs-mcp/core/features/validate/run.js";
import { validateWikiCore } from "@docs-mcp/core/features/validate/wiki.js";
import { validateXrefsCore } from "@docs-mcp/core/features/validate/xrefs.js";
import { refsCore, orphansCore } from "@docs-mcp/core/features/refs/refs.js";
import { lookupCore } from "@docs-mcp/core/features/documents/lookup.js";
import { getAllDocuments } from "@docs-mcp/core/features/documents/store.js";
import { search } from "@docs-mcp/core/features/search/search.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";

export { createEngineFromDir } from "@docs-mcp/host/engine.js";
export { parseConfigFlag } from "@docs-mcp/host/config.js";
export type { Engine } from "@docs-mcp/core/kernel/engine.js";

/**
 * The read-only entry points, bound to one engine. The harness destructures this under
 * the names it always used, so a probe body never changes when a core's signature does:
 * only the binding here does.
 */
export function engineApi(engine: Engine) {
  return {
    buildGraphCore: (opts?: Parameters<typeof buildGraphCore>[1]) => buildGraphCore(engine, opts),
    graphCore: (command: string, opts?: Parameters<typeof graphCore>[2]) => graphCore(engine, command, opts),
    validate: (target?: Parameters<typeof validate>[1], opts?: Parameters<typeof validate>[2]) =>
      validate(engine, target, opts),
    validateWikiCore: (opts?: Parameters<typeof validateWikiCore>[1]) => validateWikiCore(engine, opts),
    validateXrefsCore: (opts?: Parameters<typeof validateXrefsCore>[1]) => validateXrefsCore(engine, opts),
    refsCore: (ids: string[], opts?: Parameters<typeof refsCore>[2]) => refsCore(engine, ids, opts),
    orphansCore: (opts?: Parameters<typeof orphansCore>[1]) => orphansCore(engine, opts),
    lookupCore: (ids: string[], opts?: Parameters<typeof lookupCore>[2]) => lookupCore(engine, ids, opts),
    getAllDocuments: (forceRefresh?: boolean) => getAllDocuments(engine, forceRefresh),
    search: (query: string, cfg: Parameters<typeof search>[2], opts?: Parameters<typeof search>[3]) =>
      search(engine, query, cfg, opts),
    loadConfig: () => engine.config,
  };
}
export type EngineApi = ReturnType<typeof engineApi>;

// No type re-exports, deliberately. The harness derives every shape it needs from these
// function signatures (`Awaited<ReturnType<typeof buildGraphCore>>` and friends), so the
// swap contract is "these functions exist" and nothing more — a tree that keeps the same
// entry points but files its type declarations elsewhere still swaps in cleanly.
