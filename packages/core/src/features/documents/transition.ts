/**
 * Status transitions and their side effects: frontmatter rewrite, `succeeded_by`
 * append, deprecation banner, status-folder move, and changelog entry.
 */

import { writeFile, mkdir, rename } from "node:fs/promises";
import { dirname, basename, join } from "node:path";
import { STATUS_FOLDERS } from "../../kernel/doc/constants.js";
import { today } from "../../kernel/utils.js";
import { getDefaultScanDirs, findFileById } from "../../kernel/fs/walk.js";
import { appendChangelog } from "../../kernel/md/changelog.js";
import type { Engine } from "../../kernel/engine.js";
import { invalidateCache } from "./store.js";
import { invalidateIndex } from "../search/search.js";
import { allStatusNames, statusNames } from "../../kernel/config/types.js";

export interface TransitionOptions {
  id: string;
  toStatus: string;
  /**
   * Successor IDs recorded in the top-level `succeeded_by` array. An array because a
   * document can gain a second successor in a later transition, and because partial
   * supersession lets a still-live document carry one.
   */
  succeededBy?: string[];
  noChangelog?: boolean;
  execute?: boolean;
}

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
 * A targeted line splice, never parse-and-reserialize: ADR-KI-0006 forbids round-tripping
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
  const fmEnd = content.indexOf("\n---\n", 3);
  if (fmEnd === -1) return content;
  const insertPos = fmEnd + 5;
  const notice = `\n> ⚠️ **Superseded by ${succeededByIds.join(", ")}** on ${dateStr}.\n`;
  return content.slice(0, insertPos) + notice + content.slice(insertPos);
}

function findDecisionsRoot(filePath: string): string | null {
  let dir = dirname(filePath);
  while (dir && dir !== "/") {
    if (basename(dir) === "decisions" || basename(dir) === "proposals" || basename(dir) === "evidence") return dir;
    dir = dirname(dir);
  }
  return null;
}

async function transitionCore(engine: Engine, opts: TransitionOptions): Promise<TransitionResult> {
  const { id, toStatus, succeededBy, noChangelog = false, execute = false } = opts;

  const successors = (succeededBy ?? []).filter(s => typeof s === "string" && s.length > 0);
  if (toStatus === "superseded" && successors.length === 0) {
    throw new Error("succeeded_by is required when transitioning to superseded");
  }

  const known = allStatusNames(engine.config);
  if (!known.includes(toStatus)) {
    throw new Error(`Invalid to_status "${toStatus}". Must be one of: ${known.join(", ")}`);
  }

  const doc = await findFileById(engine, id);
  if (!doc) {
    throw new Error(`Document not found: ${id}. Searched: ${getDefaultScanDirs(engine).join(", ")}`);
  }
  const docType = String(doc.frontmatter.doc_type ?? "");
  const allowed = statusNames(engine.config, docType);
  if (!allowed.includes(toStatus)) {
    throw new Error(`Invalid to_status "${toStatus}" for a ${docType} document. Must be one of: ${allowed.join(", ")}`);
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

  const docsRoot = findDecisionsRoot(doc.path);
  let newPath = doc.path;
  // Only move ADRs to status subfolders — reports and other doc types stay in place
  if (docsRoot && doc.frontmatter.doc_type === "adr" && STATUS_FOLDERS[toStatus]) {
    const targetDir = join(docsRoot, STATUS_FOLDERS[toStatus]);
    newPath = join(targetDir, basename(doc.path));
    if (newPath !== doc.path) {
      actions.push({ description: `Move: ${engine.relativePath(doc.path)} → ${engine.relativePath(newPath)}` });
    }
  }

  if (!noChangelog) {
    const pathParts = (newPath !== doc.path ? newPath : doc.path).split("/");
    const initIdx = pathParts.indexOf("initiatives");
    const initiative = initIdx !== -1 ? pathParts[initIdx + 1] : null;
    if (initiative) {
      let changelogMsg = `${id} status → ${toStatus}`;
      if (toStatus === "superseded" && successors.length > 0) changelogMsg += ` (by ${successors.join(", ")})`;
      actions.push({ description: `Append changelog: ${initiative} — "${changelogMsg}"` });
    }
  }

  if (execute) {
    await writeFile(doc.path, newContent, "utf-8");

    if (newPath !== doc.path) {
      await mkdir(dirname(newPath), { recursive: true });
      await rename(doc.path, newPath);
    }

    if (!noChangelog) {
      const pathParts = (newPath !== doc.path ? newPath : doc.path).split("/");
      const initIdx = pathParts.indexOf("initiatives");
      const initiative = initIdx !== -1 ? pathParts[initIdx + 1] : null;
      if (initiative) {
        let changelogMsg = `${id} status → ${toStatus}`;
        if (toStatus === "superseded" && successors.length > 0) changelogMsg += ` (by ${successors.join(", ")})`;
        try {
          await appendChangelog(engine, initiative, changelogMsg, { date: dateStr });
        } catch (err) {
          // The append failed (e.g. no changelog.md). Replace the planned success action
          // with the failure, so the record an agent reads back does not claim an entry
          // was written when none was.
          const planned = `Append changelog: ${initiative} — "${changelogMsg}"`;
          const idx = actions.findIndex(a => a.description === planned);
          const failure = { description: `Changelog append failed: ${initiative} — ${(err as Error).message}` };
          if (idx !== -1) actions[idx] = failure;
          else actions.push(failure);
        }
      }
    }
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
