/**
 * Lookup engine — resolves document IDs to file paths, status, and frontmatter summary.
 */

import { join } from "node:path";
import { getDefaultScanDirs, getInitiativeSlugs, dirExists, walkMarkdown } from "../../kernel/fs/walk.js";
import { SKIP_FILES } from "../../kernel/doc/constants.js";
import type { Engine } from "../../kernel/engine.js";

export interface DocResult {
  id: string;
  file: string;
  title: string;
  summary: string;
  status: string;
  doc_type: string;
  initiative: string;
  tags: string[];
}

export interface LookupOptions {
  dirs?: string[];
}

export interface LookupResult {
  found: DocResult[];
  notFound: string[];
}

export async function lookupCore(engine: Engine, ids: string[], opts?: LookupOptions): Promise<LookupResult> {
  const extraDirs = opts?.dirs ?? [];
  const slugs = getInitiativeSlugs(engine);
  const sourceRoot = engine.sourceRoot;
  const contextPlanDirs = slugs.flatMap(s => [join(sourceRoot, s, "context"), join(sourceRoot, s, "plan")]);
  const allDirs = [...getDefaultScanDirs(engine), ...contextPlanDirs, ...extraDirs];
  const activeDirs: string[] = [];
  for (const d of allDirs) {
    if (await dirExists(d)) activeDirs.push(d);
  }

  if (!activeDirs.length) return { found: [], notFound: [...ids] };

  const docs = await walkMarkdown(activeDirs, undefined, SKIP_FILES);
  const seen = new Set<string>();
  const index = new Map<string, DocResult[]>();

  for (const doc of docs) {
    const file = engine.relativePath(doc.path);
    if (seen.has(file)) continue;
    seen.add(file);
    const fm = doc.frontmatter;
    if (!fm.id) continue;

    const result: DocResult = {
      id: fm.id,
      file,
      title: (fm.title as string) || "(no title)",
      summary: (fm.summary as string) || "",
      status: (fm.status as string) || "unknown",
      doc_type: (fm.doc_type as string) || "unknown",
      initiative: (fm.initiative as string) || "unknown",
      tags: Array.isArray(fm.tags) ? fm.tags : [],
    };

    if (!index.has(fm.id)) index.set(fm.id, []);
    index.get(fm.id)!.push(result);
  }

  const found: DocResult[] = [];
  const notFound: string[] = [];

  for (const id of ids) {
    const matches = index.get(id);
    if (matches && matches.length) {
      found.push(...matches);
    } else {
      notFound.push(id);
    }
  }

  return { found, notFound };
}
