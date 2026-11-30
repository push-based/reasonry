/**
 * Wiki page validation — walks the wiki tree and runs the wiki frontmatter schema,
 * optionally resolving each page's `sources` against the source corpus, and warns about
 * an index.md that fell behind the pages of its folder.
 */

import { readFile, readdir, stat } from "node:fs/promises";
import { join, dirname, relative } from "node:path";
import { parseFrontmatter } from "../../kernel/md/frontmatter.js";
import { OKF_VERSION, WIKI_SKIP_FILES } from "../../kernel/doc/constants.js";
import { getInitiativeSlugs, getSourceDirs, collectFiles, wikiInitiative } from "../../kernel/fs/walk.js";
import type { Engine } from "../../kernel/engine.js";
import { validateWikiFrontmatter } from "./wiki-schema.js";
import { staleWikiIndexes } from "../wiki/index-files.js";
import { namespacedTypes } from "../../kernel/config/types.js";

// Per-run state: validateWikiCore builds the source-id index and loads index.md once per
// call and threads them down. Module-level caches froze validation results for the life of
// a long-running server process — a page added or an id changed mid-session was never seen.
async function buildSourceIdIndex(engine: Engine): Promise<Set<string>> {
  const sourceIds = new Set<string>();
  const sourceDirs = getSourceDirs(engine);
  for (const dir of sourceDirs) {
    const files = await collectFiles(dir);
    for (const f of files) {
      const content = await readFile(f, "utf-8");
      const fm = parseFrontmatter(content);
      if (!fm?.id) continue;
      const id = fm.id;
      sourceIds.add(id);
      // Per-initiative documents (charter, context, plan) carry a bare id on disk and
      // are exposed as `<initiative>/<id>` by the document store, which is the form a
      // wiki page cites. Register both so the validator agrees with `read_document`.
      if (
        namespacedTypes(engine.config).has(fm.doc_type as string) &&
        typeof fm.initiative === "string" &&
        fm.initiative
      ) {
        sourceIds.add(`${fm.initiative}/${id}`);
      }
    }
  }
  return sourceIds;
}

/**
 * The wiki is an Open Knowledge Format bundle, so the frontmatter of its root `index.md`
 * declares the version the engine reads. An earlier version is an error that names the
 * command that updates the wiki.
 */
async function checkBundleIndex(wikiDir: string): Promise<string | null> {
  let text: string;
  try {
    text = await readFile(join(wikiDir, "index.md"), "utf-8");
  } catch {
    return `Missing index.md: an OKF bundle declares its version in index.md, with okf_version: "${OKF_VERSION}"`;
  }
  const fm = parseFrontmatter(text);
  if (!fm || fm.okf_version !== OKF_VERSION) {
    return `index.md must declare okf_version: "${OKF_VERSION}" in its frontmatter; run wikiphant migrate to update a wiki of an earlier version`;
  }
  return null;
}

async function validateWikiPage(
  engine: Engine,
  fm: Record<string, unknown>,
  filePath: string,
  wikiRoot: string,
  checkSources: boolean,
  sourceIdIndex: Set<string> | undefined,
): Promise<{ errors: string[]; warnings: string[] }> {
  return validateWikiFrontmatter(engine, fm, {
    // A run over a folder outside the wiki has no initiative folders to check.
    initiative: relative(wikiRoot, filePath).startsWith("..")
      ? undefined
      : (wikiInitiative(wikiRoot, filePath) ?? null),
    fileDir: dirname(filePath),
    validInitiatives: getInitiativeSlugs(engine),
    checkSources,
    sourceIdIndex: checkSources ? sourceIdIndex : undefined,
  });
}

async function collectWikiPages(dir: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const results: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectWikiPages(full)));
      continue;
    }
    if (!entry.name.endsWith(".md") || WIKI_SKIP_FILES.test(entry.name)) continue;
    results.push(full);
  }
  return results;
}

async function wikiDirExists(path: string): Promise<boolean> {
  try {
    const s = await stat(path);
    return s.isDirectory();
  } catch {
    return false;
  }
}

export interface WikiValidationIssue {
  file: string;
  title: string;
  errors: string[];
  warnings: string[];
}

export interface ValidateWikiOptions {
  dirs?: string[];
  checkSources?: boolean;
  strict?: boolean;
}

export interface WikiValidationResult {
  totalFiles: number;
  totalErrors: number;
  totalWarnings: number;
  issues: WikiValidationIssue[];
  valid: boolean;
}

export async function validateWikiCore(engine: Engine, opts: ValidateWikiOptions = {}): Promise<WikiValidationResult> {
  const wikiRoot = engine.wikiRoot();
  const scanDirs = opts.dirs?.length ? opts.dirs : wikiRoot ? [wikiRoot] : [];
  const checkSources = opts.checkSources ?? false;
  const strict = opts.strict ?? false;

  const activeDirs: string[] = [];
  for (const d of scanDirs) {
    if (await wikiDirExists(d)) activeDirs.push(d);
  }
  // A workspace (or target) with no wiki/ directory has nothing to validate — a clean
  // pass, not an error. A wiki is optional per initiative (OQ4).
  if (!activeDirs.length) {
    return { totalFiles: 0, totalErrors: 0, totalWarnings: 0, issues: [], valid: true };
  }

  const wikiDir = activeDirs[0];
  const allFiles: string[] = [];
  for (const dir of activeDirs) {
    allFiles.push(...(await collectWikiPages(dir)));
  }

  // Build once per run, not per page, and never across runs.
  const sourceIdIndex = checkSources ? await buildSourceIdIndex(engine) : undefined;
  const issues: WikiValidationIssue[] = [];
  let totalErrors = 0;
  let totalWarnings = 0;

  // The bundle's root, when the run covers it: its index.md declares the OKF version.
  if (wikiRoot && activeDirs.includes(wikiRoot)) {
    const bundleError = await checkBundleIndex(wikiRoot);
    if (bundleError) {
      issues.push({
        file: engine.relativePath(join(wikiRoot, "index.md")),
        title: "index",
        errors: [bundleError],
        warnings: [],
      });
      totalErrors++;
    }
    // The index.md files derive from the pages: one that differs fell behind them.
    for (const { path } of await staleWikiIndexes(engine)) {
      issues.push({
        file: engine.relativePath(path),
        title: "index",
        errors: [],
        warnings: ["index.md does not match the pages of its folder: rebuild the graph to write it"],
      });
      totalWarnings++;
    }
  }

  for (const filePath of allFiles) {
    const content = await readFile(filePath, "utf-8");
    const fm = parseFrontmatter(content);
    const relPath = engine.relativePath(filePath);

    if (!fm) {
      issues.push({ file: relPath, title: "?", errors: ["No YAML frontmatter found"], warnings: [] });
      totalErrors++;
      continue;
    }

    const { errors, warnings } = await validateWikiPage(
      engine,
      fm,
      filePath,
      wikiRoot ?? wikiDir,
      checkSources,
      sourceIdIndex,
    );
    if (errors.length || warnings.length) {
      issues.push({ file: relPath, title: (fm.title as string) || "?", errors, warnings });
      totalErrors += errors.length;
      totalWarnings += warnings.length;
    }
  }

  const valid = totalErrors === 0 && (!strict || totalWarnings === 0);
  return { totalFiles: allFiles.length, totalErrors, totalWarnings, issues, valid };
}
