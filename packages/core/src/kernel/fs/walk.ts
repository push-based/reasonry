// ── File system traversal utilities ─────────────────────────────────────────
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { parseFrontmatter, extractBody } from "../md/frontmatter.js";
import { SKIP_FILES } from "../doc/constants.js";
import { initiativeDir, listInitiativeSlugs } from "../config/layout.js";
import { otherTypeFolders, roleFolders } from "../config/types.js";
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
 * Get default scan directories: each initiative's decision, question, and evidence
 * folders (from the type blocks), plus the shared reports directory.
 */
export function getDefaultScanDirs(engine: Engine): string[] {
  const folders = roleFolders(engine.config);
  const dirs = getInitiativeSlugs(engine).flatMap(s => folders.map(f => join(initiativeDir(engine.sourceRoot, s), f)));
  // Include the shared reports directory (source/reports/)
  dirs.push(engine.reportsRoot);
  return dirs;
}

/**
 * Every source directory: the default scan directories, then each initiative's folders
 * for the workspace's other types (charter, context, plan). The document store, the
 * graph, lookup, and validation all read this one list.
 */
export function getSourceDirs(engine: Engine): string[] {
  const folders = otherTypeFolders(engine.config);
  const extra = getInitiativeSlugs(engine).flatMap(s => folders.map(f => join(initiativeDir(engine.sourceRoot, s), f)));
  return [...getDefaultScanDirs(engine), ...extra];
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

/**
 * Recursively collect markdown file paths from a directory.
 * Skips files matching SKIP_FILES pattern by default.
 */
export async function collectFiles(dir: string, skip: RegExp = SKIP_FILES): Promise<string[]> {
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
    if (!entry.name.endsWith(".md") || skip.test(entry.name)) continue;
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
  skip: RegExp = SKIP_FILES,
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
 * Find a document by its ID across given directories (or default scan dirs).
 */
export async function findFileById(engine: Engine, targetId: string, dirs?: string[]): Promise<ParsedDocument | null> {
  const scanDirs = dirs ?? getDefaultScanDirs(engine);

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
