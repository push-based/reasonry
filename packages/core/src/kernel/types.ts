// ── Shared type definitions for all scripts ─────────────────────────────────

export type DocType = "adr" | "rfc" | "evidence" | "charter" | "context" | "plan" | "report";

// Tag vocabularies are per-initiative data (source/initiatives/<slug>/initiative.json),
// not a fixed union — see InitiativeConfigSchema. A tag is any string the owning
// initiative's manifest declares as valid.
export type TagValue = string;

/**
 * The `links` frontmatter field: a flat, untyped list of document IDs
 * (`links: [ADR-X, EVID-Y]`). The only accepted shape — the typed map
 * (`links: { related: [...] }`) and its ten-value vocabulary were retired once
 * every corpus migrated. Structural relationships live in the top-level
 * `succeeded_by` / `resolves` / `refined_by` fields instead.
 */
export type LinksField = string[];

export interface Provenance {
  original_id: string;
  original_initiative: string;
  relocated_date: string;
  reason: string;
  history?: string;
}

export interface Frontmatter {
  doc_type?: string;
  id?: string;
  title?: string;
  summary?: string;
  status?: string;
  initiative?: string;
  date?: string;
  tags?: string[];
  owners?: string[];
  reviewers?: string[];
  /**
   * Successors of this document (replaced / absorbed / partly overtaken). The sole
   * supersession field. Deliberately loser-side (D6), like refined_by.
   */
  succeeded_by?: string[];
  /** Documents this one settled. Forward-side; promoted out of the `links` map. */
  resolves?: string[];
  /** Documents that refine this one. Deliberately loser-side (D6), like succeeded_by. */
  refined_by?: string[];
  adr_prefix?: string;
  aliases?: string[];
  provenance?: Provenance;
  links?: LinksField;
  [key: string]: unknown;
}

export interface ParsedDocument {
  path: string;
  frontmatter: Frontmatter;
  body: string;
  raw: string;
}

// Report-specific types
export type ReportType = "drift" | "contradiction" | "missing-evidence";
export type ReportStatus = "open" | "resolved" | "rejected";
export type ResolutionAction = "source-updated" | "wiki-refreshed" | "evidence-added" | "no-action-needed";
export type ReportSeverity = "low" | "medium" | "high";

export interface ReportResolution {
  resolved_by: string;
  resolved_date: string;
  action: ResolutionAction;
  resulting_docs?: string[];
  note?: string;
}

export interface ReportRejection {
  rejected_by: string;
  rejected_date: string;
  reason: string;
}

// Wiki-specific types
export type WikiCategory = "rule" | "guide" | "context" | "initiative";
export type WikiIntent = "enforce" | "execute" | "understand" | "orient";
export type WikiOperation = "generate" | "ingest" | "refresh" | "lint";

// ── Knowledge Graph types ───────────────────────────────────────────────────

/** When an attachment's content is read: at build time, or never by the engine. */
export type AttachmentLoad = "eager" | "lazy";

/**
 * One attachment on a document's node (RFC-KI-0039). A local file or an http(s) URL
 * the document names in `attachments:`. An `eager` record carries the parsed content
 * under `data`; a `lazy` record is a link the engine never reads. Keys are written in
 * a fixed order so graph.json stays byte-stable.
 */
export interface AttachmentRecord {
  kind: "file" | "url";
  /** Workspace-relative path; file records only. */
  path?: string;
  /** The URL as written; url records only. */
  url?: string;
  /** Display name from the long form, when given. */
  name?: string;
  media_type: string;
  /** Size from a stat; file records only. */
  bytes?: number;
  load: AttachmentLoad;
  /** Parsed content; eager records only. */
  data?: unknown;
}

export interface GraphNode {
  id: string;
  doc_type: string;
  title: string;
  summary?: string;
  status?: string;
  initiative?: string;
  tags?: string[];
  date?: string;
  category?: string;
  intent?: string;
  sources?: string[];
  path: string;
  /**
   * Instance data (RFC-KI-0038, RFC-KI-0039): a registered parse hook's output and
   * one record per attachment, keyed by filename or declared key. Omitted, never
   * empty, so a workspace without hooks or attachments writes exactly the graph it
   * wrote before the key existed.
   */
  ext?: {
    parsed?: Record<string, unknown>;
    attachments?: Record<string, AttachmentRecord>;
  };
}

export interface GraphEdge {
  source: string;
  target: string;
  type: string;
  /**
   * True for edges synthesized by the graph builder (e.g. derived `blocked_by`), not authored in
   * frontmatter.
   *
   * **This flag is not only a label — it changes query results.** It reads like provenance
   * ("a machine made this edge"), and it is that, but the graph engine also treats it as an
   * *exclusion switch*. Setting it removes the edge from most of `query_graph`:
   *
   * | Surface | Effect when `derived: true` |
   * | --- | --- |
   * | `ancestors` / `descendants` / `impact` / `orphans` / `viz` | Excluded — unless the caller passes an explicit `edgeType`, which bypasses the check |
   * | `clusters` / `centrality` / `path` / `components` | Excluded unconditionally — no `edgeType` escape exists on this path |
   * | `blocked` / `gating` | Included — these read `graph.edges` directly and exist to consume derived edges |
   *
   * Note the asymmetry: the two exclusion sites do not behave the same way. `buildAdjacency`
   * honours an `edgeType` override; `buildSourceGraphology` does not take one at all.
   *
   * The rationale is signal quality, not correctness: synthesized edges (notably the heuristic
   * `blocked_by`) are dense and speculative, so letting them into generic traversal or community
   * detection would swamp authored structure. But the consequence is that marking a new edge class
   * `derived` to record how it was made will also silently shrink traversal output. If you want the
   * provenance without the exclusion, you need a separate field — this one cannot express that.
   *
   * Both exclusion sites live in `engine/graph.ts`; keep this table in step with them.
   */
  derived?: boolean;
}

export interface GraphMeta {
  /**
   * Engine graph-schema version this file was built with (`GRAPH_SCHEMA_VERSION`
   * in engine/graph.ts). Stamped on every build; readers refuse a file whose
   * version is absent or older, because the *stored* edge tuples — not just the
   * query code — changed meaning between versions.
   *
   * Optional in the type only so a legacy, unstamped file still parses far enough
   * for the guard to produce a "rebuild_graph required" error. Every file this
   * engine writes carries it.
   */
  schema_version?: number;
  built_at: string;
  node_count: number;
  edge_count: number;
  scanned_dirs: string[];
  source_hash: string;
  /**
   * A content hash per file the graph depends on (scanned markdown, declared
   * attachments, declared hook modules), keyed by workspace-relative path. Content,
   * not modification time: the same files fingerprint the same on every machine, so a
   * committed graph.json reads as fresh in a fresh clone and `status` names exactly
   * the files whose bytes differ. `source_hash` is one digest over this map.
   *
   * Optional in the type only so a file written before the map existed still parses
   * far enough to be reported stale; every file this engine writes carries it.
   */
  fingerprint?: Record<string, string>;
}

export interface GraphFile {
  meta: GraphMeta;
  nodes: Record<string, GraphNode>;
  edges: GraphEdge[];
}
