/**
 * Graph materialization — walk the corpus, mint nodes, extract edges from
 * frontmatter, and write graph.json.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { walkMarkdown, getDefaultScanDirs, getInitiativeSlugs } from "../../kernel/fs/walk.js";
import { initiativeDir } from "../../kernel/config/layout.js";
import { WIKI_SKIP_FILES } from "../../kernel/doc/constants.js";
import type { Frontmatter, GraphNode, GraphEdge, GraphMeta, GraphFile, ParsedDocument } from "../../kernel/types.js";
import type { Engine } from "../../kernel/engine.js";
import { GRAPH_SCHEMA_VERSION } from "./version.js";
import { fingerprintFiles, fingerprintPaths, hashFingerprint } from "./store.js";
import { deriveBlockedEdges } from "./derive.js";
import { runDocumentHooks } from "../hooks/document.js";
import { brokenHooksMessage, type HookRegistry } from "../hooks/contract.js";

export interface BuildGraphOptions {
  dirs?: string[];
  includeWiki?: boolean;
  /**
   * Instance hooks (RFC-KI-0038), loaded by the host. A registered `parse` hook's
   * output and a document's attachments land on its node under `ext`. A registry with
   * a broken entry refuses the build: a graph that silently omits declared data is
   * worse than no graph.
   */
  hooks?: HookRegistry;
  /** When supplied, an attachment git would not commit fails the build. */
  committable?: (absPath: string) => boolean;
}

interface NodeHookOptions {
  hooks?: HookRegistry;
  committable?: (absPath: string) => boolean;
}

function getSourceScanDirs(engine: Engine): string[] {
  const slugs = getInitiativeSlugs(engine);
  const base = getDefaultScanDirs(engine);
  const sourceRoot = engine.sourceRoot;
  const extra = slugs.flatMap(s => [join(sourceRoot, s, "context"), join(sourceRoot, s, "plan")]);
  return [...base, ...extra];
}

// Charter/context/plan ids (e.g. "CHARTER", "PLAN-ROADMAP") repeat across
// initiatives, so their node ids are namespaced with the initiative slug.
// Edge sources must resolve through the same canonicalization or they end up
// attached to phantom nodes shared between initiatives.
const PER_INITIATIVE_TYPES = new Set(["charter", "context", "plan"]);

function canonicalNodeId(fm: Frontmatter): string | null {
  if (!fm.id) return null;
  const id = fm.id;
  if (PER_INITIATIVE_TYPES.has(fm.doc_type as string) && fm.initiative) {
    return `${fm.initiative}/${id}`;
  }
  return id;
}

function buildSourceNodes(engine: Engine, docs: ParsedDocument[], hookOpts: NodeHookOptions): Map<string, GraphNode> {
  const nodes = new Map<string, GraphNode>();
  const workspaceRoot = engine.root;

  for (const doc of docs) {
    const fm = doc.frontmatter;
    const id = canonicalNodeId(fm);
    if (!id) continue;

    // Instance data (RFC-KI-0038): attachments and the registered parse hook. An
    // error here is the build's, not the document's — validate reports the same
    // condition on the document; the build must not write a graph missing declared
    // data. `ext` is spread in, never set to undefined, so a workspace without hooks
    // or attachments writes byte-identical graph.json.
    const hookOut = runDocumentHooks({
      frontmatter: fm,
      body: doc.body,
      docPath: doc.path,
      relPath: engine.relativePath(doc.path),
      initiativeRoot: typeof fm.initiative === "string" ? initiativeDir(engine.sourceRoot, fm.initiative) : null,
      workspaceRoot,
      hooks: hookOpts.hooks,
      committable: hookOpts.committable,
    });
    if (hookOut.errors.length) {
      throw new Error(`${engine.relativePath(doc.path)}: ${hookOut.errors.join("; ")}`);
    }
    const ext = hookOut.ext;

    nodes.set(id, {
      id,
      doc_type: (fm.doc_type as string) ?? "unknown",
      title: (fm.title as string) ?? "",
      summary: fm.summary ?? undefined,
      status: fm.status,
      initiative: fm.initiative,
      tags: fm.tags,
      date: fm.date,
      category: undefined,
      intent: undefined,
      sources: undefined,
      path: engine.relativePath(doc.path),
      ...(ext ? { ext } : {}),
    });
  }

  return nodes;
}

function buildWikiNodes(engine: Engine, docs: ParsedDocument[], wikiRoot: string): Map<string, GraphNode> {
  const nodes = new Map<string, GraphNode>();

  for (const doc of docs) {
    const fm = doc.frontmatter;
    if (!fm.title) continue;
    if (!fm.sources || !Array.isArray(fm.sources) || fm.sources.length === 0) continue;

    const relPath = relative(wikiRoot, doc.path);
    const id = `wiki/${relPath.replace(/\.md$/, "")}`;

    nodes.set(id, {
      id,
      doc_type: "wiki",
      title: fm.title,
      summary: fm.summary ?? undefined,
      status: undefined,
      initiative: fm.initiative,
      tags: undefined,
      date: undefined,
      category: fm.category as string | undefined,
      intent: fm.intent as string | undefined,
      sources: fm.sources as string[],
      path: engine.relativePath(doc.path),
    });
  }

  return nodes;
}

function extractEdges(
  engine: Engine,
  allNodes: Map<string, GraphNode>,
  sourceDocs: ParsedDocument[],
  wikiDocs: ParsedDocument[],
  wikiRoot: string | null,
): GraphEdge[] {
  const edges: GraphEdge[] = [];

  for (const doc of sourceDocs) {
    const fm = doc.frontmatter;
    const sourceId = canonicalNodeId(fm);
    if (!sourceId) continue;

    const resolveTarget = (rawTarget: string): string => {
      if (!allNodes.has(rawTarget) && fm.initiative) {
        const namespaced = `${fm.initiative}/${rawTarget}`;
        if (allNodes.has(namespaced)) return namespaced;
      }
      return rawTarget;
    };

    // `links` is a flat, untyped list (`related` and `evidence` merged).
    // Materialized as the literal type "related" so every type-filtered consumer
    // (DEP_EDGE_TYPES, contradictions, the symmetric-`related` branch) keeps
    // working unchanged. Evidence targets are re-excluded at those consumers
    // instead of here, so the edge itself stays faithful to what was authored.
    // Non-string entries are dropped rather than stringified: the parser leaves
    // them intact for the schema to reject, and materializing an
    // "[object Object]" node here would hide that.
    if (Array.isArray(fm.links)) {
      for (const rawTarget of fm.links) {
        if (typeof rawTarget !== "string") continue;
        edges.push({ source: sourceId, target: resolveTarget(rawTarget), type: "related" });
      }
    }

    // Reports list the decisions they concern in `related_sources` (not `links`);
    // surface them as `related` edges so the graph — and the blocked/dependency
    // derivation — can see report → subject. Fixes the recall gap where a report's
    // tie to a draft ADR lived only in a frontmatter field the builder ignored.
    if (Array.isArray(fm.related_sources)) {
      for (const rawTarget of fm.related_sources) {
        if (typeof rawTarget !== "string") continue;
        edges.push({ source: sourceId, target: resolveTarget(rawTarget), type: "related" });
      }
    }

    // Supersession is authoritative but lives only in the top-level `succeeded_by`
    // array on the *predecessor* (written deterministically by addSucceededBy), never
    // in `links`. It also absorbs the old supersedes / absorbs / absorbed_by /
    // partially_superseded_by link types. Synthesize the successor->predecessor
    // `supersedes` edge here, one per successor, so traversal/contradictions stop
    // depending on the fragile reverse-link write.
    if (Array.isArray(fm.succeeded_by)) {
      for (const rawTarget of fm.succeeded_by) {
        if (typeof rawTarget !== "string" || !rawTarget) continue;
        edges.push({ source: resolveTarget(rawTarget), target: sourceId, type: "supersedes" });
      }
    }

    // `resolves` is forward-side: the settling doc names what it settled, so the
    // edge runs source -> target, already oriented "source builds on target".
    if (Array.isArray(fm.resolves)) {
      for (const rawTarget of fm.resolves) {
        if (typeof rawTarget !== "string" || !rawTarget) continue;
        edges.push({ source: sourceId, target: resolveTarget(rawTarget), type: "resolves" });
      }
    }

    // `refined_by` is deliberately loser-side (D6): the OLDER doc names the newer
    // one. Emitted PRE-FLIPPED — refiner -> refined, i.e. source = the named
    // newer doc, target = this document — the same successor -> predecessor
    // convention the `succeeded_by` block above uses. This is
    // the only place that knows the field is authored loser-side; buildAdjacency
    // no longer re-orients anything, so the flip must happen here or the
    // traversal direction silently inverts.
    if (Array.isArray(fm.refined_by)) {
      for (const rawTarget of fm.refined_by) {
        if (typeof rawTarget !== "string" || !rawTarget) continue;
        edges.push({ source: resolveTarget(rawTarget), target: sourceId, type: "refined_by" });
      }
    }
  }

  const initiativeSlugs = getInitiativeSlugs(engine);

  for (const doc of wikiDocs) {
    const fm = doc.frontmatter;
    if (!fm.title || !fm.sources || !Array.isArray(fm.sources) || !wikiRoot) continue;

    const relPath = relative(wikiRoot, doc.path);
    const wikiId = `wiki/${relPath.replace(/\.md$/, "")}`;

    for (const rawSource of fm.sources as string[]) {
      let target = rawSource;
      if (!allNodes.has(target)) {
        const namespaced = initiativeSlugs.map(s => `${s}/${rawSource}`).find(candidate => allNodes.has(candidate));
        if (namespaced) target = namespaced;
      }
      edges.push({ source: wikiId, target, type: "sources" });
    }
  }

  const seen = new Set<string>();
  return edges.filter(e => {
    const k = `${e.source}\u0000${e.target}\u0000${e.type}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

export async function buildGraphCore(engine: Engine, opts: BuildGraphOptions = {}): Promise<GraphFile> {
  const hooks = opts.hooks ?? engine.hooks;
  const committable = opts.committable ?? engine.committable;
  const broken = brokenHooksMessage(hooks);
  if (broken)
    throw new Error(
      `Cannot build graph.json while a hook module is broken — ${broken}. Fix the manifest or the module, then rebuild.`,
    );
  const useExplicitDirs = opts.dirs && opts.dirs.length > 0;
  const sourceDirs = useExplicitDirs ? opts.dirs! : getSourceScanDirs(engine);
  const wikiRoot = engine.wikiRoot();
  const includeWiki = (opts.includeWiki ?? !useExplicitDirs) && wikiRoot !== null;
  const wikiDir = includeWiki && wikiRoot ? [wikiRoot] : [];

  const sourceDocs = await walkMarkdown(sourceDirs);
  const sourceNodes = buildSourceNodes(engine, sourceDocs, { hooks, committable });

  let wikiDocs: ParsedDocument[] = [];
  let wikiNodes = new Map<string, GraphNode>();
  if (wikiDir.length && wikiRoot) {
    wikiDocs = await walkMarkdown(wikiDir, undefined, WIKI_SKIP_FILES);
    wikiNodes = buildWikiNodes(engine, wikiDocs, wikiRoot);
  }

  const allNodes = new Map<string, GraphNode>([...sourceNodes, ...wikiNodes]);
  const edges = extractEdges(engine, allNodes, sourceDocs, wikiDocs, wikiRoot);

  // Synthesize typed dependency edges the authors did not write explicitly.
  const nodeRecord = Object.fromEntries(allNodes);
  edges.push(...deriveBlockedEdges(nodeRecord, edges));

  const fingerprint = fingerprintFiles(engine, fingerprintPaths(engine, sourceDocs, wikiDocs));

  const scannedDirs = [...sourceDirs, ...wikiDir].map(d => engine.relativePath(d));
  const meta: GraphMeta = {
    schema_version: GRAPH_SCHEMA_VERSION,
    built_at: new Date().toISOString(),
    node_count: allNodes.size,
    edge_count: edges.length,
    scanned_dirs: scannedDirs,
    source_hash: hashFingerprint(fingerprint),
    fingerprint,
  };

  return { meta, nodes: Object.fromEntries(allNodes), edges };
}

/** The file's content with `built_at` removed: what decides whether a rebuild changed anything. */
function buildIdentity(graph: GraphFile): string {
  const { built_at, ...meta } = graph.meta;
  void built_at;
  return JSON.stringify({ ...graph, meta });
}

function readExistingGraph(path: string): GraphFile | null {
  try {
    return JSON.parse(readFileSync(path, "utf-8")) as GraphFile;
  } catch {
    return null;
  }
}

export async function rebuildGraph(
  engine: Engine,
  opts: BuildGraphOptions = {},
): Promise<{ nodeCount: number; edgeCount: number; schemaVersion: number }> {
  const graph = await buildGraphCore(engine, opts);
  // Idempotent on disk: when the file already there differs only in `built_at`, keep it,
  // build time included. A tracked graph.json then shows a diff exactly when the corpus
  // changed, and a rebuild on another machine of the same corpus is a no-op.
  const existing = readExistingGraph(engine.graphPath);
  if (!existing || buildIdentity(existing) !== buildIdentity(graph)) {
    writeFileSync(engine.graphPath, JSON.stringify(graph, null, 2) + "\n", "utf-8");
  }
  return {
    nodeCount: graph.meta.node_count,
    edgeCount: graph.meta.edge_count,
    schemaVersion: graph.meta.schema_version ?? GRAPH_SCHEMA_VERSION,
  };
}
