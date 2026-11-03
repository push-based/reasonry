/**
 * Cross-reference integrity: every frontmatter link target and every local body
 * link must resolve, and an active document should not cite a superseded or
 * archived one.
 */

import { readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { parseFrontmatter } from "../../kernel/md/frontmatter.js";
import { getDefaultScanDirs, getInitiativeSlugs } from "../../kernel/fs/walk.js";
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

// getDefaultScanDirs() covers decisions/proposals/evidence only, but documents legitimately
// cite charter/context/plan ids (CHARTER, PLAN-ROADMAP, CONTEXT-PROFESSIONAL) — the graph
// builder indexes those dirs for exactly that reason. Without them every such citation
// resolves to nothing and reads as a broken reference.
function xrefScanDirs(engine: Engine): string[] {
  const sourceRoot = engine.sourceRoot;
  const extra = getInitiativeSlugs(engine).flatMap(s => [join(sourceRoot, s, "context"), join(sourceRoot, s, "plan")]);
  return [...getDefaultScanDirs(engine), ...extra];
}

export function validateXrefsCore(engine: Engine, opts?: ValidateXrefsOptions): XrefValidationResult {
  let index: Map<string, DocRecord>;

  if (opts?.graphPath) {
    const result = loadGraphIndex(opts.graphPath);
    index = result.index;
  } else {
    const scanDirs = opts?.dirs?.length ? opts.dirs : xrefScanDirs(engine);
    const activeDirs = scanDirs.filter(d => dirExistsSync(d));
    if (!activeDirs.length) return { totalDocuments: 0, totalErrors: 0, totalWarnings: 0, issues: [] };
    const result = buildXrefIndex(engine, activeDirs);
    index = result.index;
  }

  const issues: XrefIssue[] = [];

  for (const [docId, doc] of index) {
    const relPath = engine.relativePath(doc.path);

    for (const [linkType, refs] of Object.entries(doc.links)) {
      if (!Array.isArray(refs)) continue;
      const fieldLabel = xrefFieldLabel(linkType);
      for (const ref of refs) {
        // A non-scalar link entry reaches here intact (the parser stopped
        // coercing them to "[object Object]"). resolveRef assumes a string;
        // skip and let the frontmatter schema report the real shape error.
        if (typeof ref !== "string") continue;
        const resolved = resolveRef(ref, doc.path, index);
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
      const seen = new Set<string>();
      for (const target of extractBodyLinks(doc.body)) {
        const mdPath = checkableMdPath(target);
        if (!mdPath || seen.has(mdPath)) continue;
        seen.add(mdPath);
        const abs = mdPath.startsWith("/") ? join(engine.root, mdPath) : resolve(dirname(doc.path), mdPath);
        if (!fileExistsSync(abs)) {
          issues.push({
            file: relPath,
            id: docId,
            severity: "warning",
            type: "broken_body_link",
            message: `body link references missing file: ${target}`,
          });
        }
      }
    }

    // Stale reference check: active documents should not reference superseded/archived documents
    // in general "see also" links. Only the flat `links` list is checked — it is the sole
    // untyped "see also" container. The directional top-level fields (`succeeded_by`,
    // `resolves`, `refined_by`) are expected to point at superseded/archived documents and
    // stay exempt, which is why they are keyed with "@" and skipped here.
    const docStatus = (doc.fm.status as string) || "";
    const isActiveDoc = !["superseded", "archived"].includes(docStatus);
    if (isActiveDoc) {
      const fieldLabel = xrefFieldLabel(FLAT_LINKS_KEY);
      for (const ref of doc.links[FLAT_LINKS_KEY] || []) {
        if (!/^(ADR-|RFC-|EVID-)/.test(ref)) continue;
        const target = index.get(ref);
        if (!target) continue;
        const targetStatus = (target.fm.status as string) || "";
        if (targetStatus === "superseded") {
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
        } else if (targetStatus === "archived") {
          issues.push({
            file: relPath,
            id: docId,
            severity: "warning",
            type: "stale_ref",
            message: `${fieldLabel} references archived ${ref}`,
          });
        }
      }
    }
  }

  // Wiki-source-drift check (RFC-KI-0005): a wiki page whose `sources` cite a source
  // document that has since been superseded or archived is stale — it was synthesized
  // from a decision that has since been replaced. Mirrors the source-side stale_ref
  // check above. Detection only: regeneration stays a human/skill concern, and this runs
  // under the internal-only `validate` tool. Source existence is validated separately
  // (validateWikiFrontmatter checkSources), so this reports drift, not missing ids.
  const wikiRoot = engine.wikiRoot();
  if (wikiRoot && dirExistsSync(wikiRoot)) {
    for (const wikiFile of collectWikiFilesSync(wikiRoot)) {
      let fm: Frontmatter | null;
      try {
        fm = parseFrontmatter(readFileSync(wikiFile, "utf-8"));
      } catch {
        continue;
      }
      if (!fm) continue;
      const sources = Array.isArray(fm.sources) ? fm.sources : [];
      if (!sources.length) continue;
      const relPath = engine.relativePath(wikiFile);
      const pageId = (fm.id as string) || relPath;
      for (const src of sources) {
        if (typeof src !== "string") continue;
        const target = index.get(src);
        if (!target) continue; // existence handled by wiki validation; drift-only here
        const targetStatus = (target.fm.status as string) || "";
        if (targetStatus === "superseded") {
          const successors = successorsOf(target.fm);
          const successorList = successors.length ? successors.join(", ") : "unknown";
          issues.push({
            file: relPath,
            id: pageId,
            severity: "warning",
            type: "wiki_source_drift",
            message: `sources cites superseded ${src} (superseded by ${successorList}) — refresh or re-source this wiki page`,
          });
        } else if (targetStatus === "archived") {
          issues.push({
            file: relPath,
            id: pageId,
            severity: "warning",
            type: "wiki_source_drift",
            message: `sources cites archived ${src} — refresh or re-source this wiki page`,
          });
        }
      }
    }
  }

  const errorCount = issues.filter(i => i.severity === "error").length;
  const warnCount = issues.filter(i => i.severity === "warning").length;

  return { totalDocuments: index.size, totalErrors: errorCount, totalWarnings: warnCount, issues };
}
