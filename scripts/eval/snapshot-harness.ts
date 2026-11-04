/**
 * Deterministic snapshot of every read-only engine entry point.
 *
 * This is the instrument for the claim "that refactor changed no behaviour", and for
 * making the same claim again after the next library swap. Run it, keep the JSON, move
 * the code, run it again, `diff`. A refactor that is behaviour-neutral produces a
 * byte-identical file; anything else produces a diff that names the probe that moved.
 *
 * It reads whatever corpus is in the current working directory and writes nothing to it
 * (the one file it creates is a throwaway graph in the OS temp dir, removed before
 * return). With no initiative present it still returns a well-formed snapshot — the
 * probes are simply empty, which is itself the correct answer for an empty template.
 *
 * ── The determinism contract ────────────────────────────────────────────────
 * Two runs of the same code over the same corpus MUST produce identical bytes, or the
 * instrument is worse than useless: it manufactures diffs and trains you to ignore them.
 * So everything that varies for reasons other than engine behaviour is normalised away:
 *
 *   - Absolute paths → repo-relative, POSIX separators. The snapshot must not encode
 *     which machine produced it.
 *   - `meta.built_at` and every other Date-derived field → dropped.
 *   - `meta.source_hash` and `meta.fingerprint` → dropped. Both hash file contents, so
 *     they are stable across machines, but they change on any corpus edit and would
 *     bury an engine change under corpus churn. The `status` probe's `fresh` flag
 *     covers their freshness role.
 *   - Collection order → sorted by a stable key. Most engine output is ordered by the
 *     filesystem walk, and readdir order is a property of the filesystem, not of the
 *     engine. Sorting costs the ability to see a pure reordering; it buys the ability to
 *     see everything else. That trade is the right way round for this instrument — a
 *     reordering that changes no member is not the failure mode a refactor produces.
 *     Sorts use the default (code-unit) comparator, never localeCompare, which would
 *     make the output depend on the machine's locale.
 *   - Float noise → scores and modularity rounded to SCORE_DECIMALS, and ranked lists
 *     re-sorted on the ROUNDED score with an id tiebreak, so two hits that differ in the
 *     15th decimal cannot swap places between runs.
 *   - Diagrams → compared as a sorted line multiset. The line order of `viz` output
 *     comes from `Object.keys(nodes)`, i.e. the walk order again.
 *   - Object keys → sorted depth-first on the way out, so `JSON.stringify` on the result
 *     is already canonical and a textual diff means what it looks like it means.
 *
 * A probe that throws is recorded as `{ probeError }` rather than aborting the run:
 * "this entry point now throws" is exactly the kind of behaviour change the snapshot
 * exists to surface, and one broken probe must not cost the other forty.
 *
 * What is normalised away is variance between RUNS, not between MACHINES. Search scores
 * are computed in filesystem-walk order, so the two files being diffed must come from
 * the same corpus on the same machine — which is what a before/after comparison is.
 *
 * ── Probe inputs ────────────────────────────────────────────────────────────
 * Probes that need a document id (traversal, refs, lookup) and the search queries are
 * derived FROM the corpus, never hardcoded: this repo is a template that ships an empty
 * source/ and wiki/, so a hardcoded id or vocabulary would be corpus content in a
 * committed file and would probe nothing anywhere else. Selection is deterministic —
 * highest-degree nodes and highest-frequency vocabulary, ties broken by id/term — and
 * the chosen inputs are emitted as the `harness.inputs` probe, so a diff shows straight
 * away whether the sample moved or the engine did.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { createEngineFromDir, engineApi, parseConfigFlag, type EngineApi } from "./engine-adapter.js";

// ── Shapes, derived from the adapter's signatures ───────────────────────────

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type Snapshot = Record<string, JsonValue>;

type Graph = Awaited<ReturnType<EngineApi["buildGraphCore"]>>;
type GraphResult = Awaited<ReturnType<EngineApi["graphCore"]>>;
type ValidationReport = Awaited<ReturnType<EngineApi["validate"]>>;
type SourceReport = NonNullable<ValidationReport["source"]>;
type WikiReport = Awaited<ReturnType<EngineApi["validateWikiCore"]>>;
type XrefReport = ReturnType<EngineApi["validateXrefsCore"]>;
type InitiativeReport = NonNullable<ValidationReport["initiative"]>;
type RefsReport = Awaited<ReturnType<EngineApi["refsCore"]>>;
type OrphanReport = Awaited<ReturnType<EngineApi["orphansCore"]>>;
type LookupReport = Awaited<ReturnType<EngineApi["lookupCore"]>>;
type DocumentEntry = Awaited<ReturnType<EngineApi["getAllDocuments"]>>[number];
type SearchHit = Awaited<ReturnType<EngineApi["search"]>>[number];

// ── Tunables ────────────────────────────────────────────────────────────────

/** Enough precision to catch a scoring change, coarse enough to absorb float noise. */
const SCORE_DECIMALS = 6;
/** Sample sizes. Small on purpose: a probe per node would swamp the diff. */
const SAMPLE_NODES = 3;
const SAMPLE_DOC_IDS = 5;
const SEARCH_LIMIT = 10;
const VOCAB_TERMS = 6;
const VOCAB_TAGS = 3;
const MIN_TERM_LENGTH = 4;

/**
 * An id no corpus can accidentally hold, so the `notFound` branch of lookup is probed
 * on every corpus including an empty one.
 */
const ABSENT_ID = "ADR-SNAPSHOT-0000";

/** Likewise for search: a query guaranteed to return nothing, probing the empty path. */
const NO_HIT_QUERY = "zzqxnonexistentterm";

/**
 * Function words only. The list stays deliberately short: filtering harder would bias
 * the probe set away from the vocabulary the corpus actually uses, which is the one
 * thing the queries are supposed to be drawn from.
 */
const STOPWORDS = new Set([
  "about",
  "after",
  "against",
  "been",
  "does",
  "from",
  "have",
  "into",
  "most",
  "must",
  "only",
  "over",
  "same",
  "some",
  "such",
  "than",
  "that",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "very",
  "were",
  "what",
  "when",
  "where",
  "whether",
  "which",
  "while",
  "will",
  "with",
  "would",
  "your",
]);

// ── Normalisers ─────────────────────────────────────────────────────────────

function repoRelative(path: string): string {
  const rel = isAbsolute(path) ? relative(process.cwd(), path) : path;
  return rel.split(sep).join("/");
}

function round(value: number): number {
  return Number(value.toFixed(SCORE_DECIMALS));
}

function sortStrings(values: readonly string[]): string[] {
  return [...values].sort();
}

/**
 * Schwartzian sort — the key is computed once per element and compared as a string.
 * Composite keys join their parts with NUL (as the graph builder's dedupe keys do): a
 * separator that can occur inside a title or a path would let two different records
 * produce the same key, and equal keys fall back to input order, which is the
 * filesystem order this whole exercise exists to escape.
 */
function sortByKey<T>(values: readonly T[], key: (value: T) => string): T[] {
  return values
    .map(value => ({ k: key(value), value }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
    .map(entry => entry.value);
}

function sortKeysDeep(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value === null || typeof value !== "object") return value;
  const out: Record<string, JsonValue> = {};
  for (const key of Object.keys(value).sort()) out[key] = sortKeysDeep(value[key]);
  return out;
}

/** Count occurrences, then rank by (count desc, value asc) — no ties left to chance. */
function rankByFrequency(values: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([value]) => value);
}

function normaliseGraph(graph: Graph): JsonValue {
  return {
    // built_at and source_hash are omitted: both are clock/mtime derived and would
    // differ on every run of identical code (see the determinism contract above).
    meta: {
      schema_version: graph.meta.schema_version ?? null,
      node_count: graph.meta.node_count,
      edge_count: graph.meta.edge_count,
      scanned_dirs: sortStrings(graph.meta.scanned_dirs.map(repoRelative)),
    },
    nodes: sortByKey(Object.values(graph.nodes), node => node.id).map(node => ({
      id: node.id,
      doc_type: node.doc_type,
      title: node.title,
      summary: node.summary ?? null,
      status: node.status ?? null,
      initiative: node.initiative ?? null,
      tags: sortStrings(node.tags ?? []),
      date: node.date ?? null,
      wiki_type: node.wiki_type ?? null,
      intent: node.intent ?? null,
      sources: sortStrings(node.sources ?? []),
      path: repoRelative(node.path),
    })),
    edges: sortByKey(graph.edges, e => `${e.source}\u0000${e.target}\u0000${e.type}`).map(e => ({
      source: e.source,
      target: e.target,
      type: e.type,
      derived: e.derived === true,
    })),
  };
}

function normaliseGraphResult(result: GraphResult): JsonValue {
  if ("clusters" in result) {
    return {
      command: result.command,
      algorithm: result.algorithm,
      resolution: round(result.resolution),
      modularity: round(result.modularity),
      trustworthy: result.trustworthy,
      clusters: result.clusters
        .map(c => ({
          size: c.size,
          nodes: sortByKey(c.nodes, n => n.id).map(n => ({ id: n.id, title: n.title ?? null })),
        }))
        .sort((a, b) => b.size - a.size || (a.nodes[0]?.id < b.nodes[0]?.id ? -1 : 1)),
    };
  }
  if ("components" in result) {
    return {
      command: result.command,
      components: result.components
        .map(c => ({
          size: c.size,
          nodes: sortByKey(c.nodes, n => n.id).map(n => ({ id: n.id, title: n.title ?? null })),
        }))
        .sort((a, b) => b.size - a.size || (a.nodes[0]?.id < b.nodes[0]?.id ? -1 : 1)),
    };
  }
  if ("ranked" in result) {
    return {
      command: result.command,
      algorithm: result.algorithm,
      ranked: result.ranked
        .map(r => ({ id: r.id, title: r.title ?? null, doc_type: r.doc_type ?? null, score: round(r.score) }))
        .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1)),
    };
  }
  if ("pairs" in result) {
    return {
      command: result.command,
      pairs: sortByKey(result.pairs, p => `${p.accepted.id}\u0000${p.conflicting.id}`).map(p => ({
        accepted: { id: p.accepted.id, title: p.accepted.title ?? null },
        conflicting: { id: p.conflicting.id, title: p.conflicting.title ?? null, status: p.conflicting.status ?? null },
      })),
    };
  }
  if ("blocked" in result) {
    return {
      command: result.command,
      blocked: sortByKey(result.blocked, b => b.id).map(b => ({
        id: b.id,
        title: b.title ?? null,
        status: b.status ?? null,
        doc_type: b.doc_type ?? null,
        gated_by: sortByKey(b.gated_by, g => g.id).map(g => ({
          id: g.id,
          title: g.title ?? null,
          status: g.status ?? null,
        })),
      })),
    };
  }
  if ("gating" in result) {
    return {
      command: result.command,
      gating: result.gating
        .map(g => ({
          id: g.id,
          title: g.title ?? null,
          status: g.status ?? null,
          blocks_count: g.blocks_count,
          blocks: sortStrings(g.blocks),
        }))
        .sort((a, b) => b.blocks_count - a.blocks_count || (a.id < b.id ? -1 : 1)),
    };
  }
  if ("diagram" in result) {
    const lines = result.diagram.split("\n");
    // A diagram is compared as a set of lines: its line order follows the node walk,
    // which is filesystem order, not engine behaviour.
    return { command: result.command, format: result.format, lineCount: lines.length, lines: sortStrings(lines) };
  }
  if ("fresh" in result) {
    return {
      command: result.command,
      fresh: result.fresh,
      changedFiles: sortStrings(result.changedFiles.map(repoRelative)),
    };
  }
  if ("path" in result) {
    return {
      command: result.command,
      from: result.from,
      to: result.to,
      length: result.length,
      // Not sorted: the order of a path IS the answer.
      path: result.path
        ? result.path.map(n => ({ id: n.id, title: n.title ?? null, doc_type: n.doc_type ?? null }))
        : null,
    };
  }
  return {
    command: result.command,
    nodes: sortByKey(result.nodes, n => n.id).map(n => ({
      id: n.id,
      title: n.title,
      doc_type: n.doc_type,
      status: n.status ?? null,
      path: repoRelative(n.path),
      isolated: n.isolated ?? null,
    })),
  };
}

function normaliseSourceReport(report: SourceReport): JsonValue {
  return {
    totalFiles: report.totalFiles,
    totalErrors: report.totalErrors,
    totalWarnings: report.totalWarnings,
    issues: sortByKey(report.issues, i => `${i.file}\u0000${i.id}`).map(i => ({
      file: repoRelative(i.file),
      id: i.id,
      errors: sortStrings(i.errors),
      warnings: sortStrings(i.warnings),
    })),
  };
}

function normaliseWikiReport(report: WikiReport): JsonValue {
  return {
    totalFiles: report.totalFiles,
    totalErrors: report.totalErrors,
    totalWarnings: report.totalWarnings,
    valid: report.valid,
    issues: sortByKey(report.issues, i => `${i.file}\u0000${i.title}`).map(i => ({
      file: repoRelative(i.file),
      title: i.title,
      errors: sortStrings(i.errors),
      warnings: sortStrings(i.warnings),
    })),
  };
}

function normaliseXrefReport(report: XrefReport): JsonValue {
  return {
    totalDocuments: report.totalDocuments,
    totalErrors: report.totalErrors,
    totalWarnings: report.totalWarnings,
    issues: sortByKey(report.issues, i => `${i.file}\u0000${i.id}\u0000${i.type}\u0000${i.message}`).map(i => ({
      file: repoRelative(i.file),
      id: i.id,
      severity: i.severity,
      type: i.type,
      message: i.message,
    })),
  };
}

function normaliseInitiativeReport(report: InitiativeReport): JsonValue {
  return {
    totalInitiatives: report.totalInitiatives,
    totalErrors: report.totalErrors,
    totalWarnings: report.totalWarnings,
    issues: sortByKey(report.issues, i => `${i.slug}\u0000${i.file}`).map(i => ({
      slug: i.slug,
      file: repoRelative(i.file),
      errors: sortStrings(i.errors),
      warnings: sortStrings(i.warnings),
    })),
  };
}

function normaliseValidation(report: ValidationReport): JsonValue {
  return {
    target: report.target,
    totalErrors: report.totalErrors,
    totalWarnings: report.totalWarnings,
    valid: report.valid,
    source: report.source ? normaliseSourceReport(report.source) : null,
    wiki: report.wiki ? normaliseWikiReport(report.wiki) : null,
    xrefs: report.xrefs ? normaliseXrefReport(report.xrefs) : null,
    initiative: report.initiative ? normaliseInitiativeReport(report.initiative) : null,
  };
}

function normaliseRefs(report: RefsReport): JsonValue {
  const references: Record<string, JsonValue> = {};
  for (const [id, entry] of Object.entries(report.references)) {
    references[id] = {
      totalReferences: entry.totalReferences,
      referencingFiles: entry.referencingFiles,
      sources: sortByKey(entry.sources, s => `${s.sourcePath}\u0000${s.sourceId ?? ""}`).map(s => ({
        sourceId: s.sourceId,
        sourcePath: repoRelative(s.sourcePath),
        isSelf: s.isSelf,
        refs: sortByKey(
          s.refs,
          r =>
            `${r.refType}\u0000${r.targetId}\u0000${String(r.lineNum ?? 0).padStart(6, "0")}\u0000${r.context ?? ""}`,
        ).map(r => ({
          refType: r.refType,
          targetId: r.targetId,
          linkField: r.linkField ?? null,
          lineNum: r.lineNum ?? null,
          context: r.context ?? null,
        })),
      })),
    };
  }
  return { references };
}

function normaliseOrphans(report: OrphanReport): JsonValue {
  return {
    totalDocuments: report.totalDocuments,
    orphans: sortByKey(report.orphans, o => o.id).map(o => ({
      id: o.id,
      relPath: repoRelative(o.relPath),
      title: o.title,
      status: o.status,
    })),
  };
}

function normaliseLookup(report: LookupReport): JsonValue {
  return {
    found: sortByKey(report.found, d => `${d.id}\u0000${d.file}`).map(d => ({
      id: d.id,
      file: repoRelative(d.file),
      title: d.title,
      summary: d.summary,
      status: d.status,
      doc_type: d.doc_type,
      initiative: d.initiative,
      tags: sortStrings(d.tags),
    })),
    notFound: sortStrings(report.notFound),
  };
}

function normaliseSearch(hits: readonly SearchHit[]): JsonValue {
  return (
    hits
      .map(hit => ({
        id: hit.id,
        score: round(hit.score),
        title: hit.title,
        doc_type: hit.doc_type,
        status: hit.status,
        initiative: hit.initiative,
        tags: sortStrings(hit.tags),
        summary: hit.summary,
        bodyExcerpt: hit.bodyExcerpt,
        currentId: hit.currentId ?? null,
        match: Object.fromEntries(Object.entries(hit.match).map(([field, terms]) => [field, sortStrings(terms)])),
      }))
      // Re-ranked on the ROUNDED score with an id tiebreak: hits that differ only in float
      // noise must not be able to swap places between runs.
      .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
  );
}

// ── Probe-input derivation ──────────────────────────────────────────────────

interface ProbeInputs {
  /** Highest-degree nodes overall — the traversal commands run against these. */
  nodeIds: string[];
  /** Highest-degree non-wiki nodes — endpoints for `path`, which is source-layer only. */
  sourceIds: string[];
  /** Highest-degree bare (non-namespaced) ids — refs and lookup key on the authored id. */
  docIds: string[];
  /** Most common initiative slug, for the initiative-filtered commands. */
  initiative: string | null;
  /** Most common doc_type, for the native-filter search probe. */
  docType: string | null;
  queries: string[];
}

function deriveInputs(graph: Graph | null, docs: readonly DocumentEntry[]): ProbeInputs {
  const nodes = graph ? Object.values(graph.nodes) : [];
  const degree = new Map<string, number>();
  for (const edge of graph?.edges ?? []) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }
  const ranked = nodes.map(n => n.id).sort((a, b) => (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || (a < b ? -1 : 1));
  const byId = new Map(nodes.map(n => [n.id, n]));

  const titleTerms = docs.flatMap(doc =>
    doc.title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(term => term.length >= MIN_TERM_LENGTH && !STOPWORDS.has(term)),
  );
  const terms = rankByFrequency(titleTerms).slice(0, VOCAB_TERMS);
  const tags = rankByFrequency(docs.flatMap(doc => doc.tags)).slice(0, VOCAB_TAGS);

  const queries = [...terms, ...tags];
  // Multi-term queries are not decoration: single terms exercise only the whole-query
  // pass, and the IDF pass (search.ts pass 2) needs a query that splits into terms.
  if (terms.length >= 2) queries.push(`${terms[0]} ${terms[1]}`);
  if (terms.length >= 4) queries.push(`${terms[2]} ${terms[3]}`);
  queries.push(NO_HIT_QUERY);

  return {
    nodeIds: ranked.slice(0, SAMPLE_NODES),
    sourceIds: ranked.filter(id => byId.get(id)?.doc_type !== "wiki").slice(0, SAMPLE_NODES),
    docIds: ranked.filter(id => !id.includes("/")).slice(0, SAMPLE_DOC_IDS),
    initiative: rankByFrequency(nodes.map(n => n.initiative ?? "").filter(Boolean))[0] ?? null,
    docType: rankByFrequency(docs.map(doc => doc.doc_type).filter(Boolean))[0] ?? null,
    queries: [...new Set(queries)].sort(),
  };
}

// ── Capture ─────────────────────────────────────────────────────────────────

export async function captureSnapshot(): Promise<Snapshot> {
  // One engine over the corpus in cwd, honouring `--config=` as the servers do. The
  // adapter binds every entry point to it; the probe bodies below are unchanged.
  const engine = createEngineFromDir(process.cwd(), { configPath: parseConfigFlag(process.argv.slice(2)) });
  const {
    buildGraphCore,
    getAllDocuments,
    graphCore,
    loadConfig,
    lookupCore,
    orphansCore,
    refsCore,
    search,
    validate,
    validateWikiCore,
    validateXrefsCore,
  } = engineApi(engine);
  const probes: Snapshot = {};
  // The graph probes read a graph the harness builds right now, not the repo's committed
  // graph.json: a snapshot must be a function of the CORPUS, not of a build artifact that
  // may be stale, absent, or from another engine version. Temp dir, not the workspace —
  // the harness never writes to the corpus it measures.
  const tempDir = mkdtempSync(join(tmpdir(), "docs-mcp-snapshot-"));
  const graphPath = join(tempDir, "graph.json");

  const scrub = (text: string): string =>
    text
      .split(tempDir)
      .join("<snapshot-tmp>")
      .split(`${process.cwd()}${sep}`)
      .join("")
      .split(process.cwd())
      .join("<workspace>");

  const probe = async (name: string, run: () => Promise<JsonValue> | JsonValue): Promise<void> => {
    try {
      probes[name] = await run();
    } catch (err) {
      probes[name] = { probeError: scrub(err instanceof Error ? err.message : String(err)) };
    }
  };

  try {
    let graph: Graph | null = null;
    try {
      graph = await buildGraphCore();
      writeFileSync(graphPath, JSON.stringify(graph), "utf-8");
      probes["graph.build"] = normaliseGraph(graph);
    } catch (err) {
      probes["graph.build"] = { probeError: scrub(err instanceof Error ? err.message : String(err)) };
    }

    const docs = await getAllDocuments().catch(() => [] as DocumentEntry[]);
    const inputs = deriveInputs(graph, docs);
    probes["harness.inputs"] = {
      nodeIds: inputs.nodeIds,
      sourceIds: inputs.sourceIds,
      docIds: inputs.docIds,
      initiative: inputs.initiative,
      docType: inputs.docType,
      queries: inputs.queries,
      absentId: ABSENT_ID,
    };

    // ── graph commands ──────────────────────────────────────────────────────
    if (graph) {
      const run =
        (command: string, opts: Record<string, unknown>): (() => Promise<JsonValue>) =>
        async () =>
          normaliseGraphResult(await graphCore(command, { graphPath, ...opts }));

      for (const command of [
        "orphans",
        "coverage",
        "clusters",
        "components",
        "centrality",
        "contradictions",
        "blocked",
        "gating",
        "status",
      ]) {
        await probe(`graph.${command}`, run(command, {}));
      }
      await probe("graph.viz.mermaid", run("viz", { vizFormat: "mermaid" }));
      await probe("graph.viz.dot", run("viz", { vizFormat: "dot" }));

      for (const id of inputs.nodeIds) {
        await probe(`graph.ancestors:${id}`, run("ancestors", { id }));
        await probe(`graph.descendants:${id}`, run("descendants", { id }));
        await probe(`graph.impact:${id}`, run("impact", { id }));
      }
      if (inputs.nodeIds.length) {
        const id = inputs.nodeIds[0];
        await probe(`graph.viz.mermaid:${id}`, run("viz", { id, vizFormat: "mermaid" }));
        await probe(`graph.viz.dot:${id}`, run("viz", { id, vizFormat: "dot" }));
        // The `edgeType` escape hatch re-admits derived edges that plain traversal drops
        // (see buildAdjacency) — a distinct code path, so it gets its own probe.
        await probe(`graph.impact:${id}#edgeType=blocked_by`, run("impact", { id, edgeType: "blocked_by" }));
      }
      if (inputs.sourceIds.length >= 2) {
        const [from, to] = inputs.sourceIds;
        await probe(`graph.path:${from}->${to}`, run("path", { id: from, target: to }));
      }
      // Two filtered probes are enough to pin the initiative-filter argument path: one
      // that filters inside the algorithm (clusters) and one that filters the result
      // (orphans, via filterByInitiative).
      if (inputs.initiative) {
        const initiative = inputs.initiative;
        await probe(`graph.clusters#initiative=${initiative}`, run("clusters", { initiative }));
        await probe(`graph.orphans#initiative=${initiative}`, run("orphans", { initiative }));
      }
    }

    // ── validation ──────────────────────────────────────────────────────────
    for (const target of ["source", "wiki", "xrefs", "initiative", "all"] as const) {
      await probe(`validate.${target}`, async () => normaliseValidation(await validate(target)));
    }
    // `validate` calls the wiki core with both cross-checks off; `pnpm run check` calls it
    // with both on, which is where the index-membership and source-id-resolution paths
    // live. Snapshot the checked configuration too or those paths go unwatched.
    await probe("validate.wiki#checked", async () =>
      normaliseWikiReport(await validateWikiCore({ checkSources: true, checkIndex: true })),
    );

    await probe("xrefs.core", () => normaliseXrefReport(validateXrefsCore()));
    // The graph-backed index is a different loader with different data (no bodies, so the
    // body-link check is skipped), not a duplicate of the probe above.
    await probe("xrefs.core#fromGraph", () => normaliseXrefReport(validateXrefsCore({ graphPath })));

    // ── refs / lookup / documents ───────────────────────────────────────────
    await probe("refs.sample", async () => normaliseRefs(await refsCore(inputs.docIds)));
    await probe("refs.orphans", async () => normaliseOrphans(await orphansCore()));
    await probe("lookup.sample", async () => normaliseLookup(await lookupCore([...inputs.docIds, ABSENT_ID])));

    await probe("documents.all", () => ({
      count: docs.length,
      // Reduced deliberately: bodies would dominate the file and any body change is
      // already visible through validation and search.
      documents: sortByKey(docs, doc => doc.id).map(doc => ({
        id: doc.id,
        doc_type: doc.doc_type,
        status: doc.status,
        initiative: doc.initiative,
        tags: sortStrings(doc.tags),
      })),
    }));

    // ── search ──────────────────────────────────────────────────────────────
    const searchConfig = loadConfig().search;
    for (const query of inputs.queries) {
      await probe(`search:${query}`, async () =>
        normaliseSearch(await search(query, searchConfig, { limit: SEARCH_LIMIT })),
      );
    }
    if (inputs.queries.length && inputs.docType) {
      const query = inputs.queries[0];
      const docType = inputs.docType;
      await probe(`search:${query}#docType=${docType}`, async () =>
        normaliseSearch(await search(query, searchConfig, { limit: SEARCH_LIMIT, docType })),
      );
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }

  return sortKeysDeep(probes) as Snapshot;
}
