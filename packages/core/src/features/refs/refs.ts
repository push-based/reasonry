/**
 * Reference engine — find all references to document IDs, or list orphans.
 */

import { relative } from "node:path";
import { WIKI_SKIP_FILES } from "../../kernel/doc/constants.js";
import { getSourceDirs, walkMarkdown } from "../../kernel/fs/walk.js";
import { extractBody } from "../../kernel/md/frontmatter.js";
import type { ParsedDocument } from "../../kernel/types.js";
import type { Engine } from "../../kernel/engine.js";
import { wikiSourceIds } from "../../kernel/doc/wiki-sources.js";
import { bodyLinkFiles } from "../validate/xrefs.js";

// The inline-id regex is derived from the engine's initiative prefixes (memoized on
// the engine, dropped when a manifest changes). A fresh non-global-state copy is built
// at the start of each core call so the /g flag's lastIndex never leaks between calls.
function buildInlineIdRegex(engine: Engine): RegExp {
  return new RegExp(engine.idPatterns().anyRoleId.source, "g");
}

export interface Ref {
  refType: "frontmatter" | "inline";
  targetId: string;
  linkField?: string;
  lineNum?: number;
  context?: string;
}

interface FileData {
  relPath: string;
  absPath: string;
  raw: string;
  fm: ParsedDocument["frontmatter"];
}

export interface OrphanResult {
  totalDocuments: number;
  orphans: Array<{ id: string; relPath: string; title: string; status: string }>;
}

export interface RefSource {
  sourceId: string | null;
  sourcePath: string;
  isSelf: boolean;
  refs: Ref[];
}

export interface RefsResult {
  references: Record<string, { totalReferences: number; referencingFiles: number; sources: RefSource[] }>;
}

export interface RefsOptions {
  dirs?: string[];
  refType?: string;
}

async function loadFiles(engine: Engine, extraDirs: string[]): Promise<FileData[]> {
  const allDocs = await walkMarkdown([...getSourceDirs(engine), ...extraDirs]);

  // Include wiki pages if wiki root exists
  const wikiRoot = engine.wikiRoot();
  const wikiDocs = wikiRoot ? await walkMarkdown([wikiRoot], undefined, WIKI_SKIP_FILES) : [];
  for (const doc of wikiDocs) {
    if (!doc.frontmatter.id && wikiRoot) {
      const relPath = relative(wikiRoot, doc.path);
      doc.frontmatter.id = `wiki/${relPath.replace(/\.md$/, "")}`;
      doc.frontmatter.doc_type = "wiki";
    }
  }

  return [...allDocs, ...wikiDocs].map(doc => ({
    relPath: engine.relativePath(doc.path),
    absPath: doc.path,
    raw: doc.raw,
    fm: doc.frontmatter,
  }));
}

/** Each loaded file's absolute path, mapped to its ID: a Markdown link resolves through it. */
function idsByPath(files: FileData[]): Map<string, string> {
  return new Map(files.filter(f => typeof f.fm.id === "string").map(f => [f.absPath, f.fm.id as string]));
}

function extractRefs(
  file: FileData,
  targetIds: string[],
  idRegex: RegExp,
  pathIds: Map<string, string>,
  root: string,
): Ref[] {
  const refs: Ref[] = [];
  // IDs match case-insensitively, but a hit carries the target as the caller wrote it,
  // so a namespaced ID such as `my-initiative/CHARTER` finds its references and keys
  // the result the caller indexes by.
  const targets = new Map(targetIds.map(t => [t.toUpperCase(), t]));

  // Records one frontmatter reference per matching ID in `values`, attributed to
  // `field`. Non-string entries are skipped rather than thrown on: the parser no
  // longer String()-coerces non-scalar link entries (they are left intact so the
  // schema can reject them), so a malformed document can put anything here.
  const collect = (values: unknown, field: string) => {
    if (!Array.isArray(values)) return;
    for (const val of values) {
      if (typeof val !== "string") continue;
      const targetId = targets.get(val.toUpperCase());
      if (targetId) refs.push({ refType: "frontmatter", targetId, linkField: field });
    }
  };

  // `links` is a flat, untyped array — no per-key field name exists, so every
  // reference is attributed to `links` itself.
  collect(file.fm.links, "links");

  // The structural fields promoted out of the `links` map: real edges that live
  // outside the links block. A superseded doc that records its successors in
  // `succeeded_by` still references them even when it carries no links block.
  collect(file.fm.succeeded_by, "succeeded_by");
  collect(file.fm.resolves, "resolves");
  collect(file.fm.refined_by, "refined_by");

  // Wiki pages cite their documents in `sources` ({ id, resource } entries, OKF v0.2).
  collect(wikiSourceIds(file.fm.sources), "sources");

  const body = extractBody(file.raw);
  const bodyOffset = file.raw.length - body.length;
  const fmLineCount = file.raw.slice(0, bodyOffset).split("\n").length - 1;
  const bodyLines = body.split("\n");

  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i];
    let match;
    idRegex.lastIndex = 0;
    while ((match = idRegex.exec(line)) !== null) {
      const targetId = targets.get(match[1].toUpperCase());
      if (targetId) {
        const context = line.trim().slice(0, 120);
        const lineNum = fmLineCount + i + 1;
        refs.push({ refType: "inline", targetId, lineNum, context });
      }
    }
  }

  // Markdown links to another document's file, such as wiki pages linking each other:
  // the link resolves to a path, and the path to the ID of the file it names.
  for (const { target, abs } of bodyLinkFiles(root, file.absPath, body)) {
    const linked = pathIds.get(abs);
    const targetId = linked ? targets.get(linked.toUpperCase()) : undefined;
    if (!targetId) continue;
    const i = bodyLines.findIndex(l => l.includes(`(${target}`) || l.includes(`]: ${target}`));
    const lineNum = i >= 0 ? fmLineCount + i + 1 : undefined;
    // A link whose text is the ID itself, such as [DEC-X-0001](DEC-X-0001-y.md), is one reference.
    if (refs.some(r => r.refType === "inline" && r.targetId === targetId && r.lineNum === lineNum)) continue;
    refs.push({ refType: "inline", targetId, lineNum, context: (i >= 0 ? bodyLines[i].trim() : target).slice(0, 120) });
  }

  return refs;
}

export async function orphansCore(engine: Engine, opts?: RefsOptions): Promise<OrphanResult> {
  const files = await loadFiles(engine, opts?.dirs ?? []);
  const idRegex = buildInlineIdRegex(engine);
  const pathIds = idsByPath(files);
  const allIds = new Map<string, { relPath: string; title: string; status: string }>();
  for (const f of files) {
    if (f.fm.id) {
      allIds.set(f.fm.id.toUpperCase(), {
        relPath: f.relPath,
        title: (f.fm.title as string) || "(no title)",
        status: (f.fm.status as string) || "unknown",
      });
    }
  }
  const orphanList: OrphanResult["orphans"] = [];
  for (const [docId, meta] of allIds) {
    let referencedByOther = false;
    for (const f of files) {
      if (f.fm.id && f.fm.id.toUpperCase() === docId) continue;
      const refs = extractRefs(f, [docId], idRegex, pathIds, engine.root);
      if (refs.length > 0) {
        referencedByOther = true;
        break;
      }
    }
    if (!referencedByOther) orphanList.push({ id: docId, ...meta });
  }
  return { totalDocuments: allIds.size, orphans: orphanList };
}

export async function refsCore(engine: Engine, ids: string[], opts?: RefsOptions): Promise<RefsResult> {
  const refType = opts?.refType ?? "all";
  const files = await loadFiles(engine, opts?.dirs ?? []);
  const idRegex = buildInlineIdRegex(engine);
  const pathIds = idsByPath(files);
  const references: RefsResult["references"] = {};
  for (const id of ids) references[id] = { totalReferences: 0, referencingFiles: 0, sources: [] };

  for (const f of files) {
    const selfId = f.fm.id?.toUpperCase() ?? null;
    const refs = extractRefs(f, ids, idRegex, pathIds, engine.root);
    if (!refs.length) continue;
    const filtered = refs.filter(r => refType === "all" || r.refType === refType);
    if (!filtered.length) continue;
    const byTarget = new Map<string, Ref[]>();
    for (const r of filtered) {
      if (!byTarget.has(r.targetId)) byTarget.set(r.targetId, []);
      byTarget.get(r.targetId)!.push(r);
    }
    for (const [targetId, targetRefs] of byTarget) {
      const isSelf = selfId === targetId.toUpperCase();
      references[targetId].sources.push({ sourceId: selfId, sourcePath: f.relPath, isSelf, refs: targetRefs });
    }
  }

  for (const id of ids) {
    const entry = references[id];
    entry.totalReferences = entry.sources.reduce((n, s) => n + s.refs.length, 0);
    entry.referencingFiles = entry.sources.length;
  }

  return { references };
}
