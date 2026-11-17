/**
 * Cross-reference integrity: every frontmatter link target and every local body
 * link must resolve, and a live document should not cite one that was replaced or refused.
 */

import { readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { extractBody, parseFrontmatter } from "../../kernel/md/frontmatter.js";
import { getSourceDirs } from "../../kernel/fs/walk.js";
import type { Engine } from "../../kernel/engine.js";
import type { Frontmatter } from "../../kernel/types.js";
import {
  FLAT_LINKS_KEY,
  buildXrefIndex,
  loadGraphIndex,
  resolveRef,
  xrefFieldLabel,
  successorsOf,
  dirExistsSync,
  fileExistsSync,
  collectWikiFilesSync,
  type DocRecord,
} from "./xrefs-index.js";
import { wikiSourceIds } from "../../kernel/doc/wiki-sources.js";
import { isLive } from "../../kernel/config/types.js";

export interface XrefIssue {
  file: string;
  id: string;
  severity: "error" | "warning";
  type: string;
  message: string;
}

export interface XrefValidationResult {
  totalDocuments: number;
  totalErrors: number;
  totalWarnings: number;
  issues: XrefIssue[];
}

export interface ValidateXrefsOptions {
  dirs?: string[];
  graphPath?: string;
}

// ── Body-link extraction ────────────────────────────────────────────────────

const FENCED_CODE = /```[\s\S]*?```/g;
const INLINE_CODE = /`[^`\n]*`/g;
const INLINE_LINK = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const REF_DEFINITION = /^\[[^\]]+\]:\s*(\S+)\s*$/gm;

/**
 * Extract markdown link targets from a document body.
 * Code fences and inline code are stripped first so example links are ignored.
 * Covers inline links `[text](target)` and reference definitions `[ref]: target`.
 */
export function extractBodyLinks(body: string): string[] {
  const stripped = body.replace(FENCED_CODE, "").replace(INLINE_CODE, "");
  const targets: string[] = [];
  for (const re of [INLINE_LINK, REF_DEFINITION]) {
    for (const m of stripped.matchAll(re)) targets.push(m[1]);
  }
  return targets;
}

/**
 * Reduce a link target to a checkable .md file path, or null if the target
 * is not a local markdown link (URLs, mailto, anchors, non-md files).
 */
function checkableMdPath(target: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return null; // http:, https:, mailto:, …
  if (target.startsWith("//") || target.startsWith("#")) return null;
  const path = target.split("#")[0].split("?")[0];
  if (!/\.md$/i.test(path)) return null;
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/**
 * The local .md files a body links to, once each: `target` as written, `abs` as resolved,
 * a leading `/` from the workspace root, anything else from the linking file's folder.
 */
export function bodyLinkFiles(root: string, filePath: string, body: string): Array<{ target: string; abs: string }> {
  const seen = new Set<string>();
  const out: Array<{ target: string; abs: string }> = [];
  for (const target of extractBodyLinks(body)) {
    const mdPath = checkableMdPath(target);
    if (!mdPath || seen.has(mdPath)) continue;
    seen.add(mdPath);
    out.push({ target, abs: mdPath.startsWith("/") ? join(root, mdPath) : resolve(dirname(filePath), mdPath) });
  }
  return out;
}

function brokenBodyLink(file: string, id: string, target: string): XrefIssue {
  return {
    file,
    id,
    severity: "warning",
    type: "broken_body_link",
    message: `body link references missing file: ${target}`,
  };
}

/** Whether a document's status is live for its type; an unknown type or status counts as live. */
function docIsLive(engine: Engine, fm: Frontmatter): boolean {
  return isLive(engine.config, (fm.doc_type as string) || "", (fm.status as string) || "");
}

/**
 * Whether citing a document points a reader at content that no longer holds: its status
 * isn't live and isn't `resolved`. A resolved question or report finished its job and records
 * how the question was settled, so a link to it is history; a superseded or rejected
 * document was replaced or refused.
 */
function isRetired(engine: Engine, fm: Frontmatter): boolean {
  return !docIsLive(engine, fm) && fm.status !== "resolved";
}

function xrefScanDirs(engine: Engine): string[] {
  return getSourceDirs(engine);
}

export function validateXrefsCore(engine: Engine, opts?: ValidateXrefsOptions): XrefValidationResult {
  let index: Map<string, DocRecord>;
  // `dirs` narrows the documents that the run judges. The index always holds every document,
  // so that a link from a judged document to a document in another folder resolves.
  let judged = (_path: string) => true;

  if (opts?.graphPath) {
    const result = loadGraphIndex(opts.graphPath);
    index = result.index;
  } else {
    const none = { totalDocuments: 0, totalErrors: 0, totalWarnings: 0, issues: [] };
    if (opts?.dirs?.length) {
      const dirs = opts.dirs.filter(d => dirExistsSync(d)).map(d => resolve(d) + sep);
      if (!dirs.length) return none;
      judged = path => dirs.some(d => resolve(engine.resolvePath(path)).startsWith(d));
    }
    const activeDirs = [...new Set([...xrefScanDirs(engine), ...(opts?.dirs ?? [])])].filter(d => dirExistsSync(d));
    if (!activeDirs.length) return none;
    const result = buildXrefIndex(engine, activeDirs);
    index = result.index;
  }

  const issues: XrefIssue[] = [];
  let totalDocuments = 0;

  for (const [docId, doc] of index) {
    if (!judged(doc.path)) continue;
    totalDocuments++;
    const relPath = engine.relativePath(doc.path);

    for (const [linkType, refs] of Object.entries(doc.links)) {
      if (!Array.isArray(refs)) continue;
      const fieldLabel = xrefFieldLabel(linkType);
      for (const ref of refs) {
        // A non-scalar link entry reaches here intact (the parser stopped
        // coercing them to "[object Object]"). resolveRef assumes a string;
        // skip and let the frontmatter schema report the real shape error.
        if (typeof ref !== "string") continue;
        const resolved = resolveRef(ref, doc.path, index, engine.idPatterns().roleId);
        // "unknown" — neither an id-shaped token nor a path — is reported when it resolves
        // to nothing (a bare word is a real broken reference), but not when the index does
        // hold it: a real id whose prefix the pattern simply does not list (e.g. RPT-) has
        // exists=true and must not be flagged.
        if ((resolved.type === "id" || resolved.type === "unknown") && !resolved.exists) {
          issues.push({
            file: relPath,
            id: docId,
            severity: "error",
            type: "broken_id",
            message: `${fieldLabel} references unknown ID: ${ref}`,
          });
        } else if (resolved.type === "path") {
          const exists = resolved.absPath ? fileExistsSync(resolved.absPath) : false;
          if (!exists) {
            issues.push({
              file: relPath,
              id: docId,
              severity: "error",
              type: "broken_path",
              message: `${fieldLabel} references missing file: ${ref}`,
            });
          }
        }
      }
    }

    // Body-link check: every local .md link in the body must resolve to an existing
    // file. Skipped when docs were loaded from graph.json (bodies unavailable).
    if (doc.body) {
      for (const { target, abs } of bodyLinkFiles(engine.root, doc.path, doc.body)) {
        if (!fileExistsSync(abs)) issues.push(brokenBodyLink(relPath, docId, target));
      }
    }

    // Stale reference check: a live document should not reference a retired one (see
    // isRetired: superseded, rejected, and other statuses that aren't live, but not
    // resolved) in general "see also" links. Only the flat `links` list is checked — it is the sole
    // untyped "see also" container. The directional top-level fields (`succeeded_by`,
    // `resolves`, `refined_by`) are expected to point at retired documents and
    // stay exempt, which is why they are keyed with "@" and skipped here.
    if (docIsLive(engine, doc.fm)) {
      const fieldLabel = xrefFieldLabel(FLAT_LINKS_KEY);
      for (const ref of doc.links[FLAT_LINKS_KEY] || []) {
        if (!engine.idPatterns().roleId.test(ref)) continue;
        const target = index.get(ref);
        if (!target || !isRetired(engine, target.fm)) continue;
        const targetStatus = (target.fm.status as string) || "";
        if (targetStatus !== "superseded") {
          issues.push({
            file: relPath,
            id: docId,
            severity: "warning",
            type: "stale_ref",
            message: `${fieldLabel} references ${targetStatus} ${ref}`,
          });
        } else {
          const successors = successorsOf(target.fm);
          if (successors.includes(docId)) {
            issues.push({
              file: relPath,
              id: docId,
              severity: "warning",
              type: "self_superseded_ref",
              message: `${fieldLabel} references ${ref}, which ${docId} itself supersedes — drop it (the supersession record already captures the relationship)`,
            });
          } else {
            issues.push({
              file: relPath,
              id: docId,
              severity: "warning",
              type: "stale_ref",
              message: `${fieldLabel} references superseded ${ref} (superseded by ${successors.join(", ") || "unknown"})`,
            });
          }
        }
      }
    }
  }

  // Wiki-source-drift check: a wiki page whose `sources` cite a source
  // document that has since been superseded is stale — it was synthesized
  // from a decision that has since been replaced. Mirrors the source-side stale_ref
  // check above. Detection only: regeneration stays a human/skill concern, and this runs
  // under the Keeper-only `validate` tool. Source existence is validated separately
  // (validateWikiFrontmatter checkSources), so this reports drift, not missing ids.
  const wikiRoot = engine.wikiRoot();
  if (wikiRoot && dirExistsSync(wikiRoot)) {
    for (const wikiFile of collectWikiFilesSync(wikiRoot)) {
      let fm: Frontmatter | null;
      let raw: string;
      try {
        raw = readFileSync(wikiFile, "utf-8");
        fm = parseFrontmatter(raw);
      } catch {
        continue;
      }
      if (!fm) continue;
      const relPath = engine.relativePath(wikiFile);
      const pageId = (fm.id as string) || relPath;
      // Wiki pages link to each other with relative Markdown links; a link to a page that
      // was removed or renamed is the same broken body link a source document can have.
      for (const { target, abs } of bodyLinkFiles(engine.root, wikiFile, extractBody(raw))) {
        if (!fileExistsSync(abs)) issues.push(brokenBodyLink(relPath, pageId, target));
      }
      const sources = wikiSourceIds(fm.sources);
      if (!sources.length) continue;
      const at = (fm.generated as { at?: unknown } | undefined)?.at;
      const generatedAt = typeof at === "string" ? Date.parse(at) : NaN;
      for (const src of sources) {
        const target = index.get(src);
        if (!target) continue; // existence handled by wiki validation; drift-only here
        // Stale page: the source changed after the page was generated, by
        // its status date or its last change in git.
        if (!Number.isNaN(generatedAt)) {
          const date = typeof target.fm.date === "string" ? Date.parse(`${target.fm.date}T00:00:00Z`) : NaN;
          const sourcePath = isAbsolute(target.path) ? engine.relativePath(target.path) : target.path;
          const changed = Date.parse(engine.lastChanged(sourcePath) ?? "");
          const newer = [date, changed].filter(t => t > generatedAt);
          if (newer.length) {
            issues.push({
              file: relPath,
              id: pageId,
              severity: "warning",
              type: "wiki_page_stale",
              message: `${src} changed after this page was generated (${new Date(Math.max(...newer)).toISOString()}) — refresh the page`,
            });
          }
        }
        const targetStatus = (target.fm.status as string) || "";
        if (isRetired(engine, target.fm)) {
          const successors = successorsOf(target.fm);
          const cited =
            targetStatus === "superseded"
              ? `superseded ${src} (superseded by ${successors.length ? successors.join(", ") : "unknown"})`
              : `${targetStatus} ${src}`;
          issues.push({
            file: relPath,
            id: pageId,
            severity: "warning",
            type: "wiki_source_drift",
            message: `sources cites ${cited} — refresh or re-source this wiki page`,
          });
        }
      }
    }
  }

  const errorCount = issues.filter(i => i.severity === "error").length;
  const warnCount = issues.filter(i => i.severity === "warning").length;

  return { totalDocuments, totalErrors: errorCount, totalWarnings: warnCount, issues };
}
