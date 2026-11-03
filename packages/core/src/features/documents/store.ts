/**
 * Document store — loads, caches, and resolves documents from the workspace.
 */
import { join, relative } from "node:path";
import { walkMarkdown, getDefaultScanDirs, getInitiativeSlugs, findFileById } from "../../kernel/fs/walk.js";
import { WIKI_SKIP_FILES } from "../../kernel/doc/constants.js";
import type { ParsedDocument } from "../../kernel/types.js";
import type { Engine } from "../../kernel/engine.js";

export interface DocumentEntry {
  id: string;
  path: string;
  relativePath: string;
  doc_type: string;
  title: string;
  summary: string;
  status: string;
  /** Replacement ids from frontmatter (set on superseded/archived docs); [] otherwise. */
  succeeded_by: string[];
  initiative: string;
  tags: string[];
  /** Alternate search terms (RFC-KI-0007); folded into the indexed body at index time. */
  aliases: string[];
  /** Native provenance/* trust tags (RFC-KI-0008), extracted from `tags` for before-limit filtering. */
  provenance: string[];
  date: string;
  body: string;
  raw: string;
}

// The document cache lives on the engine (one per workspace), keyed by this symbol.
const DOC_CACHE = Symbol("documents.cache");
interface DocCache {
  entries: DocumentEntry[] | null;
  builtAt: number;
}
const docCache = (engine: Engine): DocCache => engine.slot<DocCache>(DOC_CACHE, () => ({ entries: null, builtAt: 0 }));

const PER_INITIATIVE_TYPES = new Set(["charter", "context", "plan"]);

function toEntry(engine: Engine, doc: ParsedDocument): DocumentEntry | null {
  const fm = doc.frontmatter;
  if (!fm.id && !fm.title) return null;

  // Namespace per-initiative IDs to avoid collisions (e.g. CHARTER in two initiatives)
  let id = (fm.id as string) ?? "";
  if (PER_INITIATIVE_TYPES.has(fm.doc_type as string) && fm.initiative && id) {
    id = `${fm.initiative}/${id}`;
  }

  return {
    id,
    path: doc.path,
    relativePath: engine.relativePath(doc.path),
    doc_type: (fm.doc_type as string) ?? "unknown",
    title: (fm.title as string) ?? "",
    summary: (fm.summary as string) ?? "",
    status: (fm.status as string) ?? "",
    succeeded_by: Array.isArray(fm.succeeded_by) ? fm.succeeded_by : [],
    initiative: (fm.initiative as string) ?? "",
    tags: Array.isArray(fm.tags) ? fm.tags : [],
    aliases: Array.isArray(fm.aliases) ? fm.aliases : [],
    provenance: Array.isArray(fm.tags) ? fm.tags.filter(t => typeof t === "string" && t.startsWith("provenance/")) : [],
    date: (fm.date as string) ?? "",
    body: doc.body,
    raw: doc.raw,
  };
}

export async function getAllDocuments(engine: Engine, forceRefresh = false): Promise<DocumentEntry[]> {
  const c = docCache(engine);
  if (c.entries && !forceRefresh && Date.now() - c.builtAt < 30_000) return [...c.entries];

  const sourceRoot = engine.sourceRoot;
  const wikiRoot = engine.wikiRoot();
  const sourceDirs = getDefaultScanDirs(engine);
  const slugs = getInitiativeSlugs(engine);
  for (const s of slugs) {
    sourceDirs.push(join(sourceRoot, s, "context"));
    sourceDirs.push(join(sourceRoot, s, "plan"));
  }

  const sourceDocs = await walkMarkdown(sourceDirs);
  const wikiDocs = wikiRoot ? await walkMarkdown([wikiRoot], undefined, WIKI_SKIP_FILES) : [];

  // For wiki docs, synthesize an id from path
  for (const doc of wikiDocs) {
    if (!doc.frontmatter.id && wikiRoot) {
      const relPath = relative(wikiRoot, doc.path);
      doc.frontmatter.id = `wiki/${relPath.replace(/\.md$/, "")}`;
      doc.frontmatter.doc_type = "wiki";
    }
  }

  const allDocs = [...sourceDocs, ...wikiDocs];
  const entries: DocumentEntry[] = [];
  for (const doc of allDocs) {
    const entry = toEntry(engine, doc);
    if (entry) entries.push(entry);
  }

  c.entries = entries;
  c.builtAt = Date.now();
  return [...entries];
}

export async function getDocumentById(engine: Engine, id: string): Promise<DocumentEntry | null> {
  const docs = await getAllDocuments(engine);
  // Exact match first, then try as suffix match for namespaced IDs (e.g. "CHARTER" → "my-initiative/CHARTER")
  const found = docs.find(d => d.id === id) ?? docs.find(d => d.id.endsWith(`/${id}`));
  if (found) return found;

  // Fallback: scan for the file if not in cache, over the SAME directories the cache builds
  // (getDefaultScanDirs plus each initiative's context/ and plan/) — otherwise a fresh
  // context or plan doc is invisible to the fallback though the cache would have held it.
  const fbRoot = engine.sourceRoot;
  const fbDirs = getDefaultScanDirs(engine);
  for (const s of getInitiativeSlugs(engine)) {
    fbDirs.push(join(fbRoot, s, "context"), join(fbRoot, s, "plan"));
  }
  const doc = await findFileById(engine, id, fbDirs);
  if (!doc) return null;
  return toEntry(engine, doc);
}

export function invalidateCache(engine: Engine): void {
  const c = docCache(engine);
  c.entries = null;
  c.builtAt = 0;
}
