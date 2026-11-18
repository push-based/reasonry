/**
 * Source document validation — walks the corpus, runs the frontmatter schema plus
 * the two deterministic body checks over every file, and reports cross-file id
 * collisions.
 */

import { readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { parseFrontmatter, extractBody } from "../../kernel/md/frontmatter.js";
import { initiativeDir } from "../../kernel/config/layout.js";
import { getInitiativeSlugs, getSourceDirs, dirExists, collectFiles } from "../../kernel/fs/walk.js";
import type { Engine } from "../../kernel/engine.js";
import { validateSourceFrontmatter } from "./source-schema.js";
import { checkIntraDocument } from "../conformance/self-consistency.js";
import { checkTemplateConformance } from "../conformance/template.js";
import { runDocumentHooks } from "../hooks/document.js";
import type { HookRegistry } from "../hooks/contract.js";
import { namespacedTypes, templateContracts } from "../../kernel/config/types.js";

export interface SourceValidationIssue {
  file: string;
  id: string;
  errors: string[];
  warnings: string[];
}

export interface SourceValidationResult {
  totalFiles: number;
  totalErrors: number;
  totalWarnings: number;
  issues: SourceValidationIssue[];
}

export interface ValidateSourceOptions {
  dirs?: string[];
  strict?: boolean;
  /**
   * Instance hooks, loaded by the host and passed in as values. A
   * document's registered `validate` hook runs here after the engine's own schema;
   * its `parse` hook runs too, output discarded, so `check` fails on what
   * `rebuild_graph` would refuse. Absent means no hooks.
   */
  hooks?: HookRegistry;
  /** When supplied, an attachment git would not commit is an error on the document. */
  committable?: (absPath: string) => boolean;
}

export interface ValidateSourceDocumentOptions {
  /** Absolute path the document has, or would have. It need not exist. */
  filePath: string;
  /** The document's full text, frontmatter included. */
  content: string;
  hooks?: HookRegistry;
  committable?: (absPath: string) => boolean;
  /** The initiative slugs the workspace holds; computed once per run by the caller. */
  validInitiatives: string[];
}

export interface DocumentValidation {
  /** The document's frontmatter, or null when there is none. */
  frontmatter: ReturnType<typeof parseFrontmatter>;
  errors: string[];
  warnings: string[];
}

/**
 * Every per-document check the source core runs, over one document's text: the
 * frontmatter schema, instance hooks and attachments, the intra-document checks, and
 * body-template conformance. The corpus walk and the cross-file id collision check
 * stay in `validateSourceCore`; `upsert_document` runs this over a candidate before
 * it writes, so the same rules gate a save that gate a commit.
 */
/** The banner transition_status writes when a document is superseded with no successor. */
const SUPERSEDED_BANNER = /^> ⚠️ \*\*Superseded\*\* on \d{4}-\d{2}-\d{2}: \S/m;

export function validateSourceDocument(engine: Engine, opts: ValidateSourceDocumentOptions): DocumentValidation {
  const { filePath, content } = opts;
  const fm = parseFrontmatter(content);
  if (!fm) return { frontmatter: null, errors: ["No YAML frontmatter found"], warnings: [] };

  const errors: string[] = [];
  const warnings: string[] = [];
  const body = extractBody(content);
  const schema = validateSourceFrontmatter(engine, fm, filePath, {
    validInitiatives: opts.validInitiatives,
    supersededBanner: SUPERSEDED_BANNER.test(body),
  });
  errors.push(...schema.errors);
  warnings.push(...schema.warnings);

  // Instance hooks and attachments. Runs whenever the source core
  // runs, so a domain rule fails a save, a check, and the validate tool alike. A
  // broken hook module never reaches here: the registry marks it and the initiative
  // core reports it once, on the manifest.
  const hookOut = runDocumentHooks({
    frontmatter: fm,
    body,
    docPath: filePath,
    relPath: engine.relativePath(filePath),
    initiativeRoot: typeof fm.initiative === "string" ? initiativeDir(engine.sourceRoot, fm.initiative) : null,
    workspaceRoot: engine.root,
    hooks: opts.hooks,
    committable: opts.committable,
  });
  errors.push(...hookOut.errors);
  warnings.push(...hookOut.warnings);

  // Intra-document checks. Warnings only — these are
  // heuristics over prose, and the mechanical tier must not block a document on a
  // judgement it cannot actually make. The semantic half is the reader sub-agent's.
  warnings.push(...checkIntraDocument(fm, body));

  // Body-template conformance. Same tier and same reasoning as the intra-document
  // checks above: a section set and a size ceiling are mechanically decidable, so
  // they run here; the register half of the writing standard is not, so it does not.
  warnings.push(...checkTemplateConformance(fm, body, content.split("\n").length, templateContracts(engine.config)));

  return { frontmatter: fm, errors, warnings };
}

/**
 * A document of an initiative sits directly in its type's folder: the
 * status lives in the frontmatter, never in a subfolder. Raw material lives outside the
 * type folders, in `source/raw/` or the initiative's own folders.
 */
function nestedFolderError(engine: Engine, filePath: string): string | null {
  const rel = relative(engine.sourceRoot, filePath).split(sep);
  // initiative / folder / file — anything deeper is a nested folder.
  if (rel.length <= 3 || rel[0] === "..") return null;
  const [slug, folder] = rel;
  return `Nested folder: documents live directly in ${folder}/, with the status in the frontmatter. Move the file to ${join(slug, folder, rel[rel.length - 1])}.`;
}

export async function validateSourceCore(
  engine: Engine,
  opts?: ValidateSourceOptions,
): Promise<SourceValidationResult> {
  const hooks = opts?.hooks ?? engine.hooks;
  const committable = opts?.committable ?? engine.committable;
  const VALID_INITIATIVES = getInitiativeSlugs(engine);
  const scanDirs = opts?.dirs?.length ? opts.dirs : getSourceDirs(engine);
  const activeDirs: string[] = [];
  for (const d of scanDirs) {
    if (await dirExists(d)) activeDirs.push(d);
  }
  if (!activeDirs.length) return { totalFiles: 0, totalErrors: 0, totalWarnings: 0, issues: [] };

  // A scan that `dirs` restricts covers the files that a full scan covers: a file outside the
  // document folders, such as an initiative's AGENTS.md or its raw material, is not a document.
  const documentDirs = getSourceDirs(engine).map(d => resolve(d) + sep);
  const isDocument = (f: string) => !opts?.dirs?.length || documentDirs.some(d => resolve(f).startsWith(d));
  const allFiles: string[] = [];
  for (const dir of activeDirs) {
    allFiles.push(...(await collectFiles(dir)).filter(isDocument));
  }

  const issues: SourceValidationIssue[] = [];
  let totalErrors = 0;
  let totalWarnings = 0;
  // id → the files declaring it, for the cross-file collision check below.
  const idOwners = new Map<string, string[]>();
  const perInitiative = namespacedTypes(engine.config);
  const issueByFile = new Map<string, SourceValidationIssue>();

  function issueFor(file: string, id: string): SourceValidationIssue {
    let issue = issueByFile.get(file);
    if (!issue) {
      issue = { file, id, errors: [], warnings: [] };
      issues.push(issue);
      issueByFile.set(file, issue);
    }
    return issue;
  }

  for (const filePath of allFiles) {
    const content = await readFile(filePath, "utf-8");
    const relPath = engine.relativePath(filePath);
    const nested = nestedFolderError(engine, filePath);
    if (nested) {
      issueFor(relPath, "?").errors.push(nested);
      totalErrors += 1;
    }
    const {
      frontmatter: fm,
      errors,
      warnings,
    } = validateSourceDocument(engine, {
      filePath,
      content,
      hooks,
      committable,
      validInitiatives: VALID_INITIATIVES,
    });

    if (fm?.id) {
      // A charter, context, or plan ID repeats across initiatives: the store and the graph
      // key it as `<initiative>/<id>`, so only a repeat inside one initiative collides.
      const id = perInitiative.has(fm.doc_type as string) && fm.initiative ? `${fm.initiative}/${fm.id}` : fm.id;
      idOwners.set(id, [...(idOwners.get(id) ?? []), relPath]);
    }
    if (errors.length || warnings.length) {
      const issue = issueFor(relPath, (fm?.id as string) || "?");
      issue.errors.push(...errors);
      issue.warnings.push(...warnings);
      totalErrors += errors.length;
      totalWarnings += warnings.length;
    }
  }

  // Duplicate IDs are invisible to the per-file schema check but corrupt everything
  // downstream that keys documents by id (graph nodes, xref resolution, lookup): the
  // Maps silently keep whichever file was read last. Fail loudly on every participant
  // so a mis-minted ID surfaces here instead of quietly shadowing a real document.
  for (const [id, owners] of idOwners) {
    if (owners.length < 2) continue;
    for (const file of owners) {
      const others = owners.filter(o => o !== file);
      const bare = id.slice(id.indexOf("/") + 1);
      issueFor(file, bare).errors.push(`Duplicate id "${bare}" — also declared by: ${others.join(", ")}`);
      totalErrors++;
    }
  }

  return { totalFiles: allFiles.length, totalErrors, totalWarnings, issues };
}
