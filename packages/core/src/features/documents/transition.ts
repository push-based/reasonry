/**
 * Status transitions and their side effects: frontmatter rewrite, `succeeded_by`
 * append, and deprecation banner. The file stays where it is.
 */

import { writeFile } from "node:fs/promises";
import { today } from "../../kernel/utils.js";
import { getSourceDirs, findFileById } from "../../kernel/fs/walk.js";
import type { Engine } from "../../kernel/engine.js";
import { invalidateCache } from "./store.js";
import { invalidateIndex } from "../search/search.js";
import { allStatusNames, statusNames } from "../../kernel/config/types.js";
import { RESOLUTION_ACTIONS } from "../../kernel/doc/constants.js";

export interface TransitionOptions {
  id: string;
  toStatus: string;
  /**
   * Successor IDs recorded in the top-level `succeeded_by` array. An array because a
   * document can gain a second successor in a later transition, and because partial
   * supersession lets a still-live document carry one.
   */
  succeededBy?: string[];
  /**
   * Why a document is superseded with no successor. Written into the body's
   * banner; required when `toStatus` is "superseded" and `succeededBy` is empty.
   */
  reason?: string;
  /**
   * How a report was closed. Required when a report moves to its fixed `resolved` status:
   * written as the frontmatter `resolution` block, and `note` replaces the placeholder
   * under the body's `## Resolution` heading.
   */
  resolution?: ReportResolutionInput;
  execute?: boolean;
}

export interface ReportResolutionInput {
  action: string;
  note: string;
  resultingDocs?: string[];
  /** Who resolved it; defaults to "maintainer". */
  resolvedBy?: string;
}

/** The body line report_issue writes under `## Resolution`. */
export const RESOLUTION_PLACEHOLDER = "<Pending — to be filled when this report is resolved.>";

export interface TransitionAction {
  description: string;
}

export interface TransitionResult {
  id: string;
  fromStatus: string;
  toStatus: string;
  filePath: string;
  newFilePath: string;
  actions: TransitionAction[];
  executed: boolean;
}

function updateStatus(content: string, newStatus: string, dateStr: string): string {
  // Scope the rewrite to the frontmatter block. A regex over the whole file rewrites the
  // first `status:`/`date:` line ANYWHERE — so a document whose frontmatter carries no
  // status key had the rewrite land in its body while the real status never changed.
  const lines = content.split("\n");
  const bounds = frontmatterLineBounds(lines);
  if (!bounds) return content;
  const [fmStart, fmEnd] = bounds;
  for (let i = fmStart; i < fmEnd; i++) {
    lines[i] = lines[i].replace(/^(status:\s*).+$/, `$1${newStatus}`).replace(/^(date:\s*).+$/, `$1${dateStr}`);
  }
  return lines.join("\n");
}

/**
 * Parse the items out of a single-line YAML flow sequence body — the `"A", "B"` from
 * inside `["A", "B"]`. Quotes are optional and an empty body yields `[]`. Deliberately
 * simple: it only ever sees the one-line array shape this file writes.
 */
function parseSimpleArray(inner: string): string[] {
  return inner
    .split(",")
    .map(s =>
      s
        .trim()
        .replace(/^["']|["']$/g, "")
        .trim(),
    )
    .filter(s => s.length > 0);
}

/** Line range `[first, last)` of the frontmatter body, or null when there is none. */
function frontmatterLineBounds(lines: string[]): [number, number] | null {
  if (lines[0]?.trim() !== "---") return null;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") return [1, i];
  }
  return null;
}

/**
 * Append `succeededById` to the top-level `succeeded_by` array, creating the key when
 * it is absent. Append-tolerant by design: a document can gain a second successor in a
 * later transition, and partial supersession means a live document may already carry
 * one. Handles all four shapes — key absent, single-line flow array, block list, and
 * the ID already being present (returns null so the caller can skip the action).
 *
 * A targeted line splice, never parse-and-reserialize: DEC-KI-0006 forbids round-tripping
 * frontmatter through a YAML serializer because it would reflow unrelated keys/comments.
 */
function addSucceededBy(content: string, succeededById: string): string | null {
  const lines = content.split("\n");
  const bounds = frontmatterLineBounds(lines);
  if (!bounds) return content;
  const [fmStart, fmEnd] = bounds;

  let keyIdx = -1;
  for (let i = fmStart; i < fmEnd; i++) {
    if (lines[i].startsWith("succeeded_by:")) {
      keyIdx = i;
      break;
    }
  }

  // Shape A — no key yet. Splice a fresh one-element flow array after the status line.
  if (keyIdx === -1) {
    for (let i = fmStart; i < fmEnd; i++) {
      if (/^status:\s*.+$/.test(lines[i])) {
        lines.splice(i + 1, 0, `succeeded_by: ["${succeededById}"]`);
        return lines.join("\n");
      }
    }
    lines.splice(fmEnd, 0, `succeeded_by: ["${succeededById}"]`);
    return lines.join("\n");
  }

  const rest = lines[keyIdx].slice("succeeded_by:".length).trim();

  // Shape B — single-line flow array: `succeeded_by: ["A"]` (also covers `[]`).
  const flow = rest.match(/^\[(.*)\]$/);
  if (flow) {
    const items = parseSimpleArray(flow[1]);
    if (items.includes(succeededById)) return null;
    items.push(succeededById);
    lines[keyIdx] = `succeeded_by: [${items.map(i => `"${i}"`).join(", ")}]`;
    return lines.join("\n");
  }

  // Shape C — block list: bare `succeeded_by:` followed by `  - "A"` item lines.
  if (rest === "") {
    const items: string[] = [];
    let indent = "  ";
    let end = keyIdx + 1;
    while (end < fmEnd) {
      const m = lines[end].match(/^(\s+)-\s*(.*)$/);
      if (!m) break;
      indent = m[1];
      items.push(m[2].trim().replace(/^["']|["']$/g, ""));
      end++;
    }
    if (items.includes(succeededById)) return null;
    lines.splice(end, 0, `${indent}- "${succeededById}"`);
    return lines.join("\n");
  }

  // Shape D — a bare scalar left over from hand-authoring. Normalise to a flow array
  // rather than silently dropping the value already there.
  const existing = rest.replace(/^["']|["']$/g, "");
  if (existing === succeededById) return null;
  lines[keyIdx] = `succeeded_by: ["${existing}", "${succeededById}"]`;
  return lines.join("\n");
}

function addDeprecationNotice(content: string, succeededByIds: string[], dateStr: string): string {
  return addBanner(content, `> ⚠️ **Superseded by ${succeededByIds.join(", ")}** on ${dateStr}.`);
}

/**
 * Write the `resolution` block into the frontmatter, replacing one already there, and put
 * the note under the body's `## Resolution` heading: in place of the placeholder, or as a
 * new section when the body has no such heading.
 */
function addResolution(content: string, r: ReportResolutionInput, dateStr: string): string {
  const lines = content.split("\n");
  const bounds = frontmatterLineBounds(lines);
  if (!bounds) return content;
  const [fmStart, fmEnd] = bounds;
  const block = [
    "resolution:",
    `  resolved_by: ${JSON.stringify(r.resolvedBy?.trim() || "maintainer")}`,
    `  resolved_date: ${JSON.stringify(dateStr)}`,
    `  action: ${r.action}`,
    ...(r.resultingDocs?.length ? [`  resulting_docs: ${JSON.stringify(r.resultingDocs)}`] : []),
    `  note: ${JSON.stringify(r.note.trim())}`,
  ];
  const start = lines.slice(fmStart, fmEnd).findIndex(l => /^resolution:\s*$/.test(l));
  if (start === -1) lines.splice(fmEnd, 0, ...block);
  else {
    let end = fmStart + start + 1;
    while (end < fmEnd && /^\s+\S/.test(lines[end])) end++;
    lines.splice(fmStart + start, end - fmStart - start, ...block);
  }
  let out = lines.join("\n");
  if (out.includes(RESOLUTION_PLACEHOLDER)) out = out.replace(RESOLUTION_PLACEHOLDER, r.note.trim());
  else if (!/^## Resolution\s*$/m.test(out)) out = `${out.replace(/\n*$/, "")}\n\n## Resolution\n\n${r.note.trim()}\n`;
  return out;
}

/** Insert a one-line banner right after the frontmatter. */
function addBanner(content: string, line: string): string {
  const fmEnd = content.indexOf("\n---\n", 3);
  if (fmEnd === -1) return content;
  const insertPos = fmEnd + 5;
  return `${content.slice(0, insertPos)}\n${line}\n${content.slice(insertPos)}`;
}

async function transitionCore(engine: Engine, opts: TransitionOptions): Promise<TransitionResult> {
  const { id, toStatus, succeededBy, execute = false } = opts;

  const successors = (succeededBy ?? []).filter(s => typeof s === "string" && s.length > 0);
  const reason = opts.reason?.trim() ?? "";
  if (toStatus === "superseded" && successors.length === 0 && !reason) {
    throw new Error("Superseding needs succeeded_by, or a reason when no document replaces this one");
  }

  const known = allStatusNames(engine.config);
  if (!known.includes(toStatus)) {
    throw new Error(`Invalid to_status "${toStatus}". Must be one of: ${known.join(", ")}`);
  }

  const doc = await findFileById(engine, id);
  if (!doc) {
    throw new Error(`Document not found: ${id}. Searched: ${getSourceDirs(engine).join(", ")}`);
  }
  const docType = String(doc.frontmatter.doc_type ?? "");
  const allowed = statusNames(engine.config, docType);
  if (!allowed.includes(toStatus)) {
    throw new Error(`Invalid to_status "${toStatus}" for a ${docType} document. Must be one of: ${allowed.join(", ")}`);
  }

  const closesReport = docType === "report" && toStatus === "resolved";
  if (opts.resolution && !closesReport) {
    throw new Error("resolution applies only when a report moves to resolved");
  }
  if (closesReport) {
    const r = opts.resolution;
    if (!r?.note?.trim())
      throw new Error("Resolving a report needs resolution: an action and a note on what was done, or why nothing was");
    if (!RESOLUTION_ACTIONS.includes(r.action as (typeof RESOLUTION_ACTIONS)[number])) {
      throw new Error(`Invalid resolution action "${r.action}". Must be one of: ${RESOLUTION_ACTIONS.join(", ")}`);
    }
  }

  const fromStatus = (doc.frontmatter.status as string) || "unknown";
  const dateStr = today();
  const actions: TransitionAction[] = [];

  let newContent = updateStatus(doc.raw, toStatus, dateStr);
  actions.push({ description: `Update frontmatter: status → ${toStatus}, date → ${dateStr}` });

  if (toStatus === "superseded" && successors.length > 0) {
    const recorded: string[] = [];
    for (const successor of successors) {
      const appended = addSucceededBy(newContent, successor);
      if (appended === null) {
        actions.push({ description: `succeeded_by already lists "${successor}" — no change` });
        continue;
      }
      newContent = appended;
      recorded.push(successor);
      actions.push({ description: `Add succeeded_by: "${successor}"` });
    }
    // Banner only what this transition actually recorded. `succeeded_by` appends, so
    // re-transitioning is a supported operation — and an unconditional banner would
    // stack duplicates in the body while the array itself correctly reports "no change".
    if (recorded.length > 0) {
      newContent = addDeprecationNotice(newContent, recorded, dateStr);
      actions.push({ description: `Add deprecation notice after frontmatter` });
    }
  }
  if (closesReport && opts.resolution) {
    newContent = addResolution(newContent, opts.resolution, dateStr);
    actions.push({
      description: `Write the resolution block (${opts.resolution.action}) and the note under ## Resolution`,
    });
  }
  if (toStatus === "superseded" && successors.length === 0) {
    newContent = addBanner(newContent, `> ⚠️ **Superseded** on ${dateStr}: ${reason}`);
    actions.push({ description: `Add superseded notice with the reason after frontmatter` });
  }

  // The status lives in the frontmatter only: the file stays where it is.
  const newPath = doc.path;

  if (execute) {
    await writeFile(doc.path, newContent, "utf-8");
  }

  return {
    id,
    fromStatus,
    toStatus,
    filePath: engine.relativePath(doc.path),
    newFilePath: engine.relativePath(newPath),
    actions,
    executed: execute,
  };
}

export async function transitionStatus(engine: Engine, opts: TransitionOptions): Promise<TransitionResult> {
  const result = await transitionCore(engine, opts);
  if (result.executed) {
    invalidateCache(engine);
    invalidateIndex(engine);
  }
  return result;
}
