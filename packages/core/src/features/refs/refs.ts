/**
 * Reference engine — find all references to document IDs, or list orphans.
 */

import { relative } from "node:path";
import { WIKI_SKIP_FILES } from "../../kernel/doc/constants.js";
import { RAW_EVIDENCE_DIR } from "../../kernel/config/layout.js";
import { getInitiativeDirs, dirExists, walkMarkdown } from "../../kernel/fs/walk.js";
import { extractBody } from "../../kernel/md/frontmatter.js";
import type { ParsedDocument } from "../../kernel/types.js";
import type { Engine } from "../../kernel/engine.js";

// The inline-id regex is derived from the engine's initiative prefixes (memoized on
// the engine, dropped when a manifest changes). A fresh non-global-state copy is built
// at the start of each core call so the /g flag's lastIndex never leaks between calls.
function buildInlineIdRegex(engine: Engine): RegExp {
  return new RegExp(engine.idPatterns().anyAdr.source, "g");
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
  const scanDirsArr = [...getInitiativeDirs(engine), ...extraDirs];
  const activeDirs: string[] = [];
  for (const d of scanDirsArr) {
    if (await dirExists(d)) activeDirs.push(d);
  }
  if (!activeDirs.length) return [];
  const allDocs = await walkMarkdown(activeDirs, path => !path.includes(RAW_EVIDENCE_DIR));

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
    raw: doc.raw,
    fm: doc.frontmatter,
  }));
}

function extractRefs(file: FileData, targetIds: string[], idRegex: RegExp): Ref[] {
  const refs: Ref[] = [];
  const targetSet = new Set(targetIds);

  // Records one frontmatter reference per matching ID in `values`, attributed to
  // `field`. Non-string entries are skipped rather than thrown on: the parser no
  // longer String()-coerces non-scalar link entries (they are left intact so the
  // schema can reject them), so a malformed document can put anything here.
  const collect = (values: unknown, field: string) => {
    if (!Array.isArray(values)) return;
    for (const val of values) {
      if (typeof val !== "string") continue;
      const upper = val.toUpperCase();
      if (targetSet.has(upper)) {
        refs.push({ refType: "frontmatter", targetId: upper, linkField: field });
      }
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

  // Wiki pages use top-level `sources` array instead of `links`; route through collect()
  // so a non-string entry is skipped, not thrown on (matching every other field).
  collect(file.fm.sources, "sources");

  const body = extractBody(file.raw);
  const bodyOffset = file.raw.length - body.length;
  const fmLineCount = file.raw.slice(0, bodyOffset).split("\n").length - 1;
  const bodyLines = body.split("\n");

  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i];
    let match;
    idRegex.lastIndex = 0;
    while ((match = idRegex.exec(line)) !== null) {
      const foundId = match[1].toUpperCase();
      if (targetSet.has(foundId)) {
        const context = line.trim().slice(0, 120);
        const lineNum = fmLineCount + i + 1;
        refs.push({ refType: "inline", targetId: foundId, lineNum, context });
      }
    }
  }

  return refs;
}

export async function orphansCore(engine: Engine, opts?: RefsOptions): Promise<OrphanResult> {
  const files = await loadFiles(engine, opts?.dirs ?? []);
  const idRegex = buildInlineIdRegex(engine);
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
      const refs = extractRefs(f, [docId], idRegex);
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
  const references: RefsResult["references"] = {};
  for (const id of ids) references[id] = { totalReferences: 0, referencingFiles: 0, sources: [] };

  for (const f of files) {
    const selfId = f.fm.id?.toUpperCase() ?? null;
    const refs = extractRefs(f, ids, idRegex);
    if (!refs.length) continue;
    const filtered = refs.filter(r => refType === "all" || r.refType === refType);
    if (!filtered.length) continue;
    const byTarget = new Map<string, Ref[]>();
    for (const r of filtered) {
      if (!byTarget.has(r.targetId)) byTarget.set(r.targetId, []);
      byTarget.get(r.targetId)!.push(r);
    }
    for (const [targetId, targetRefs] of byTarget) {
      const isSelf = selfId === targetId;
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
