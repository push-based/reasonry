// ── File system traversal utilities ─────────────────────────────────────────
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { parseFrontmatter, extractBody } from "../md/frontmatter.js";
import { initiativeDir, listInitiativeSlugs } from "../config/layout.js";
import { allTypeFolders } from "../config/types.js";
import { WIKI_SKIP_FILES } from "../doc/constants.js";
import type { Engine } from "../engine.js";
import type { ParsedDocument } from "../types.js";

/** Get initiative directory names from source root */
export function getInitiativeSlugs(engine: Engine): string[] {
  return listInitiativeSlugs(engine.sourceRoot);
}

/** Get all initiative root paths */
export function getInitiativeDirs(engine: Engine): string[] {
  return getInitiativeSlugs(engine).map(s => initiativeDir(engine.sourceRoot, s));
}

/**
 * Every source directory: each initiative's type folders, decisions, questions, and
 * evidence first, then the shared reports directory. A document is a Markdown file in one
 * of these folders. The document store, the graph, lookup, transitions, and
 * validation all read this one list.
 */
export function getSourceDirs(engine: Engine): string[] {
  const folders = allTypeFolders(engine.config);
  const dirs = getInitiativeSlugs(engine).flatMap(s => folders.map(f => join(initiativeDir(engine.sourceRoot, s), f)));
  dirs.push(engine.reportsRoot);
  return dirs;
}

/** Code-unit order by name, so a walk is the same on every filesystem. */
function byName(a: { name: string }, b: { name: string }): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

export async function dirExists(path: string): Promise<boolean> {
  try {
    const s = await stat(path);
    return s.isDirectory();
  } catch {
    return false;
  }
}

export async function fileExists(path: string): Promise<boolean> {
  try {
    const s = await stat(path);
    return s.isFile();
  } catch {
    return false;
  }
}

/** Recursively collect Markdown file paths from a directory, except the names `skip` matches. */
export async function collectFiles(dir: string, skip?: RegExp): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  entries.sort(byName);

  const results: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectFiles(full, skip)));
      continue;
    }
    if (!entry.name.endsWith(".md") || skip?.test(entry.name)) continue;
    results.push(full);
  }
  return results;
}

/**
 * Walk markdown files in given directories, parse frontmatter, and return parsed documents.
 * Optionally filter by a predicate on the file path.
 */
export async function walkMarkdown(
  dirs: string[],
  filter?: (path: string) => boolean,
  skip?: RegExp,
): Promise<ParsedDocument[]> {
  const results: ParsedDocument[] = [];

  for (const dir of dirs) {
    if (!(await dirExists(dir))) continue;
    const files = await collectFiles(dir, skip);

    for (const filePath of files) {
      if (filter && !filter(filePath)) continue;
      try {
        const raw = await readFile(filePath, "utf-8");
        const frontmatter = parseFrontmatter(raw);
        if (!frontmatter) continue;
        const body = extractBody(raw);
        results.push({ path: filePath, frontmatter, body, raw });
      } catch {
        /* skip unreadable */
      }
    }
  }
  return results;
}

/**
 * The wiki's pages, with the fields the engine derives for each. A page is an Open Knowledge
 * Format concept, so its ID is its path under the wiki root, its initiative is the folder
 * under the wiki root that holds it, and its summary is its `description`.
 */
export async function walkWikiPages(wikiRoot: string): Promise<ParsedDocument[]> {
  const docs = await walkMarkdown([wikiRoot], undefined, WIKI_SKIP_FILES);
  for (const doc of docs) {
    const fm = doc.frontmatter;
    const rel = relative(wikiRoot, doc.path);
    if (!fm.id) {
      fm.id = `wiki/${rel.replace(/\.md$/, "")}`;
      fm.doc_type = "wiki";
    }
    fm.initiative = wikiInitiative(wikiRoot, doc.path);
    fm.summary = typeof fm.description === "string" ? fm.description : undefined;
  }
  return docs;
}

/** The initiative of a wiki page: the folder under the wiki root that holds it, if one does. */
export function wikiInitiative(wikiRoot: string, pagePath: string): string | undefined {
  const parts = relative(wikiRoot, pagePath).split(sep);
  return parts.length > 1 && parts[0] !== ".." ? parts[0] : undefined;
}

/** Find a document by its ID across the given directories, or every source directory. */
export async function findFileById(engine: Engine, targetId: string, dirs?: string[]): Promise<ParsedDocument | null> {
  const scanDirs = dirs ?? getSourceDirs(engine);

  for (const dir of scanDirs) {
    if (!(await dirExists(dir))) continue;
    const result = await scanDirForId(dir, targetId);
    if (result) return result;
  }
  return null;
}

async function scanDirForId(dir: string, targetId: string): Promise<ParsedDocument | null> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  entries.sort(byName);

  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const result = await scanDirForId(full, targetId);
      if (result) return result;
      continue;
    }
    if (!entry.name.endsWith(".md")) continue;
    try {
      const raw = await readFile(full, "utf-8");
      const frontmatter = parseFrontmatter(raw);
      if (frontmatter && frontmatter.id === targetId) {
        const body = extractBody(raw);
        return { path: full, frontmatter, body, raw };
      }
    } catch {
      /* skip */
    }
  }
  return null;
}
