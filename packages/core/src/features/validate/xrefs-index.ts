/**
 * The document index cross-reference validation runs against.
 *
 * Two sources, one shape: scan the corpus directly (bodies available), or read a
 * built graph.json (bodies unavailable, edges already resolved).
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { parseFrontmatter, extractBody } from "../../kernel/md/frontmatter.js";
import type { Engine } from "../../kernel/engine.js";
import { SKIP_FILES, WIKI_SKIP_FILES } from "../../kernel/doc/constants.js";
import { assertGraphSchemaVersion } from "../graph/version.js";
import type { Frontmatter, GraphFile } from "../../kernel/types.js";

/** Index key holding a flat, untyped `links: [ID, ID]` array. */
export const FLAT_LINKS_KEY = "links";

/** Link-bearing fields that live at the top level of frontmatter, not under `links`. */
const TOP_LEVEL_LINK_FIELDS = ["succeeded_by", "resolves", "refined_by"] as const;

export interface DocRecord {
  path: string;
  fm: Frontmatter;
  /**
   * Link targets by field. Keys are either a `links` map sub-key (`related`),
   * the flat-list key `links`, or a top-level field marked with a leading "@"
   * (`@succeeded_by`) so it cannot collide with a map key of the same name.
   */
  links: Record<string, string[]>;
  /** Markdown body (content after frontmatter). Absent when loaded from graph.json. */
  body?: string;
}

/**
 * Human-readable name for a DocRecord.links key. Only two kinds of key exist:
 * the flat list (`links`) and the "@"-marked top-level fields, which render bare
 * because that is where they actually live in the file.
 */
export function xrefFieldLabel(key: string): string {
  return key.startsWith("@") ? key.slice(1) : key;
}

/**
 * Documents that replaced this one, read from the top-level `succeeded_by` array —
 * the sole supersession field.
 */
export function successorsOf(fm: Frontmatter): string[] {
  const out: string[] = [];
  for (const id of Array.isArray(fm.succeeded_by) ? fm.succeeded_by : []) {
    if (typeof id === "string" && id && !out.includes(id)) out.push(id);
  }
  return out;
}

export function dirExistsSync(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function fileExistsSync(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** Recursively collect wiki markdown page files (sync), skipping non-page files. */
export function collectWikiFilesSync(dir: string): string[] {
  let entries: import("node:fs").Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const results: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectWikiFilesSync(full));
      continue;
    }
    if (!entry.name.endsWith(".md") || WIKI_SKIP_FILES.test(entry.name)) continue;
    results.push(full);
  }
  return results;
}

export function buildXrefIndex(
  engine: Engine,
  scanDirs: string[],
): { index: Map<string, DocRecord>; pathIndex: Map<string, string> } {
  const index = new Map<string, DocRecord>();
  const pathIndex = new Map<string, string>();

  function scan(dir: string): void {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        scan(full);
        continue;
      }
      if (!entry.name.endsWith(".md") || SKIP_FILES.test(entry.name)) continue;
      try {
        const content = readFileSync(full, "utf-8");
        const fm = parseFrontmatter(content);
        if (fm && fm.id) {
          const links: Record<string, string[]> = {};
          // `links` is a flat, untyped array; it occupies a single index key.
          if (Array.isArray(fm.links)) {
            links[FLAT_LINKS_KEY] = fm.links;
          }
          // Fold the promoted top-level fields into the same index so the generic
          // existence check covers them too (a typo'd succeeded_by target was
          // previously unreported). Keyed with a "@" marker so they cannot collide
          // with a same-named map key — `resolves` exists in both places today.
          for (const field of TOP_LEVEL_LINK_FIELDS) {
            const v = fm[field];
            if (Array.isArray(v) && v.length) links[`@${field}`] = v;
          }
          index.set(fm.id, { path: full, fm, links, body: extractBody(content) });
          pathIndex.set(engine.relativePath(full), fm.id);
        }
      } catch {
        /* skip */
      }
    }
  }

  for (const dir of scanDirs) {
    if (dirExistsSync(dir)) scan(dir);
  }

  return { index, pathIndex };
}

export function loadGraphIndex(path: string): { index: Map<string, DocRecord>; pathIndex: Map<string, string> } {
  let raw: string;
  try {
    raw = readFileSync(path, "utf-8");
  } catch {
    throw new Error(`graph.json not found at ${path}. Rebuild with rebuild_graph.`);
  }

  let graph: GraphFile;
  try {
    graph = JSON.parse(raw) as GraphFile;
  } catch (err) {
    throw new Error(`graph.json is malformed: ${(err as Error).message}`, { cause: err });
  }

  if (!graph.nodes || !graph.edges) {
    throw new Error(`graph.json is malformed: missing "nodes" or "edges" keys`);
  }

  // Same stale-graph guard the traversal path applies. Without it an unstamped or v1
  // graph.json passed straight through here and validate() reported against stored
  // edge directions this engine no longer uses.
  assertGraphSchemaVersion(graph.meta, path);

  const index = new Map<string, DocRecord>();
  const pathIndex = new Map<string, string>();

  for (const [id, node] of Object.entries(graph.nodes)) {
    const fm: Frontmatter = {
      id: node.id,
      doc_type: node.doc_type,
      title: node.title,
      status: node.status,
      initiative: node.initiative,
      tags: node.tags,
      date: node.date,
    };
    index.set(id, { path: node.path, fm, links: {} });
    pathIndex.set(node.path, id);
  }

  for (const edge of graph.edges) {
    const doc = index.get(edge.source);
    if (!doc) continue;
    if (!doc.links[edge.type]) doc.links[edge.type] = [];
    doc.links[edge.type].push(edge.target);
  }

  // Reconstruct each predecessor's `succeeded_by` from the graph's own supersession edges,
  // so successorsOf() can name the successor on the graph path too (build.ts emits the
  // reverse `supersedes` edge; a hand-built graph may carry the forward `succeeded_by`).
  const addSuccessor = (predId: string, succId: string): void => {
    const pred = index.get(predId);
    if (!pred) return;
    const arr = Array.isArray(pred.fm.succeeded_by) ? pred.fm.succeeded_by : [];
    if (!arr.includes(succId)) arr.push(succId);
    (pred.fm as Record<string, unknown>).succeeded_by = arr;
  };
  for (const edge of graph.edges) {
    if (edge.type === "succeeded_by") addSuccessor(edge.source, edge.target);
    else if (edge.type === "supersedes") addSuccessor(edge.target, edge.source);
  }

  return { index, pathIndex };
}

export function resolveRef(
  ref: string,
  docPath: string,
  index: Map<string, DocRecord>,
  roleId: RegExp,
): { type: string; value: string; absPath?: string; exists: boolean | null } {
  if (roleId.test(ref)) {
    return { type: "id", value: ref, exists: index.has(ref) };
  }
  if (ref.includes("/") || ref.endsWith(".md")) {
    const absPath = resolve(dirname(docPath), ref);
    return { type: "path", value: ref, absPath, exists: null };
  }
  return { type: "unknown", value: ref, exists: index.has(ref) };
}
