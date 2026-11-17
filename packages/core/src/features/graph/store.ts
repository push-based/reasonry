/**
 * The graph.json artifact: reading it, fingerprinting the corpus it was built
 * from, and reporting whether it is still fresh.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { getInitiativeSlugs, getSourceDirs, walkMarkdown } from "../../kernel/fs/walk.js";
import { initiativeDir } from "../../kernel/config/layout.js";
import { WIKI_SKIP_FILES } from "../../kernel/doc/constants.js";
import type { GraphMeta, GraphFile, ParsedDocument } from "../../kernel/types.js";
import type { Engine } from "../../kernel/engine.js";
import { declaredAttachmentPaths } from "../hooks/attachments.js";
import { assertGraphSchemaVersion } from "./version.js";

export function loadGraph(path: string): GraphFile {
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
  // Before any traversal. A stale file parses fine and answers every query — wrongly.
  assertGraphSchemaVersion(graph.meta, path);
  return graph;
}

/** 16 hex chars of a file's sha256, or "absent" when it cannot be read. */
function fileHash(path: string): string {
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 16);
  } catch {
    return "absent";
  }
}

/**
 * The corpus fingerprint: every file the graph depends on, keyed by workspace-relative
 * path, mapped to a hash of its CONTENT. Content rather than modification time, so the
 * map is identical on every machine that holds the same files: a committed graph.json
 * reads as fresh in a fresh clone, and `checkStatus` can name exactly the files whose
 * bytes differ. Keys are sorted, so equal corpora serialize to equal bytes.
 */
export function fingerprintFiles(engine: Engine, filePaths: string[]): Record<string, string> {
  const entries = filePaths
    .map(p => [engine.relativePath(p), fileHash(p)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(entries);
}

/** One digest over a fingerprint map. Stamped into `meta.source_hash` at build time. */
export function hashFingerprint(fingerprint: Record<string, string>): string {
  const lines = Object.keys(fingerprint)
    .sort()
    .map(k => `${k}:${fingerprint[k]}`);
  return createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16);
}

/**
 * Digest of the corpus at `filePaths` — what a build stamps and what `checkStatus`
 * recomputes, so both sides must go through this one function.
 */
export function computeSourceHash(engine: Engine, filePaths: string[]): string {
  return hashFingerprint(fingerprintFiles(engine, filePaths));
}

/**
 * Every file the graph depends on: the scanned markdown, plus each document's declared
 * attachments and each initiative's declared hook module. The build and
 * `checkStatus` must fingerprint the same set, or a hooked graph reads as permanently
 * stale (or, worse, an edited attachment never does). Paths are resolved lexically:
 * a missing file hashes as `:0`, which is a change like any other.
 */
export function fingerprintPaths(engine: Engine, sourceDocs: ParsedDocument[], wikiDocs: ParsedDocument[]): string[] {
  const paths = new Set<string>();
  for (const doc of sourceDocs) {
    paths.add(doc.path);
    for (const p of declaredAttachmentPaths(doc.path, doc.frontmatter)) paths.add(p);
  }
  for (const doc of wikiDocs) paths.add(doc.path);
  for (const slug of getInitiativeSlugs(engine)) {
    const hooks = engine.manifestConfig(slug)?.hooks;
    if (typeof hooks === "string" && hooks) paths.add(resolve(initiativeDir(engine.sourceRoot, slug), hooks));
  }
  return [...paths];
}

export async function checkStatus(
  engine: Engine,
  gPath: string,
  meta: GraphMeta,
): Promise<{ fresh: boolean; changed: string[] }> {
  const wikiRoot = engine.wikiRoot();
  const relWiki = wikiRoot ? engine.relativePath(wikiRoot) : null;
  // scanned_dirs are stored workspace-relative so graph.json is portable; they are
  // anchored on the engine's root here, never on the process's directory.
  const recorded = (relWiki ? meta.scanned_dirs.filter(d => d !== relWiki) : meta.scanned_dirs).map(d =>
    engine.resolvePath(d),
  );
  const hasWiki = relWiki && meta.scanned_dirs.includes(relWiki);
  // The folders that a build covers today count too, so that an initiative or a type folder
  // added after the build makes the graph stale. A build of named folders records no wiki, and
  // it is compared with those folders only.
  const sourceDirs = hasWiki || !relWiki ? [...new Set([...recorded, ...getSourceDirs(engine)])] : recorded;

  const sourceDocs = await walkMarkdown(sourceDirs);
  const wikiDocs = hasWiki && wikiRoot ? await walkMarkdown([wikiRoot], undefined, WIKI_SKIP_FILES) : [];

  const current = fingerprintFiles(engine, fingerprintPaths(engine, sourceDocs, wikiDocs));
  if (hashFingerprint(current) === meta.source_hash) {
    return { fresh: true, changed: [] };
  }

  // Every path whose recorded and current hashes differ: edited, added (no recorded
  // hash), or deleted (no current hash). A file written by an engine that recorded no
  // per-file map can only say that the digest differs, so everything is reported.
  const before = meta.fingerprint ?? {};
  const paths = new Set([...Object.keys(before), ...Object.keys(current)]);
  const changed = [...paths].filter(p => before[p] !== current[p]).sort();
  return { fresh: false, changed };
}
