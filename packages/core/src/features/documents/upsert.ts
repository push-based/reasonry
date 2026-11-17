/**
 * Upsert a source document: create it when no `id` is given, update it otherwise,
 * from one structured request rather than from hand-edited markdown.
 *
 *   - Frontmatter is merged: a given key is set, `null` removes it, everything else is
 *     left as written. `id`, `doc_type`, `initiative`, and `status` are not settable
 *     here; status moves belong to `transition_status`, which also relocates decisions.
 *   - The body is described as `sections` (heading → markdown, `null` removes) or, when
 *     the initiative registers a `format` hook for the type, as `data` that the hook
 *     renders. A formatted body is parsed back with the `parse` hook and must yield the
 *     same data, so what is written is what the graph will read.
 *   - Before anything is written, the candidate runs through every per-document rule
 *     `check` runs (schema, hooks, attachments, template conformance). Errors refuse
 *     the write and are returned; warnings are returned and do not block.
 *
 * Dry-run by default, like scaffold and transition. Creation mints its ID through
 * the scaffold path, so the sequence has one owner.
 */

import { writeFile } from "node:fs/promises";
import type { Engine } from "../../kernel/engine.js";
import type { Frontmatter } from "../../kernel/types.js";
import { parseFrontmatter } from "../../kernel/md/frontmatter.js";
import { yamlString } from "../../kernel/md/yaml.js";
import { getInitiativeSlugs } from "../../kernel/fs/walk.js";
import { initiativeDir } from "../../kernel/config/layout.js";
import { escapeForRegex } from "../../kernel/doc/constants.js";
import type { TemplateContract } from "../../kernel/config/schema.js";
import { canonicalize, extractH2 } from "../conformance/template.js";
import {
  brokenHooksMessage,
  frozenClone,
  hooksFor,
  runFormatHook,
  runParseHook,
  sortKeysDeep,
  type HookContext,
  type HookRegistry,
} from "../hooks/contract.js";
import { resolveAttachments } from "../hooks/attachments.js";
import { validateSourceDocument } from "../validate/source.js";
import { invalidateIndex } from "../search/search.js";
import { getDocumentById, invalidateCache } from "./store.js";
import { scaffoldDocument } from "./scaffold.js";
import { typeBlock } from "../../kernel/config/types.js";

export interface UpsertOptions {
  /** The document to update. Absent means create. */
  id?: string;
  /** Create only: a type the configuration declares, except report. */
  type?: string;
  /** Create only, for a type with named IDs: the name part of the ID. */
  name?: string;
  /** Create only. */
  initiative?: string;
  /** Required on create. On update, replaces the title in the frontmatter and the H1. */
  title?: string;
  /** Frontmatter keys to set; `null` removes a key. */
  frontmatter?: Record<string, unknown>;
  /** Body sections by heading; `null` removes a section. Not with `data`. */
  sections?: Record<string, string | null>;
  /** Structured body data for the type's `format` hook. Not with `sections`. */
  data?: Record<string, unknown>;
  execute?: boolean;
  hooks?: HookRegistry;
  committable?: (absPath: string) => boolean;
}

export interface UpsertResult {
  action: "create" | "update";
  id: string;
  filePath: string;
  /** The document as it was, or would be, written. */
  content: string;
  /** What the request changes, one line each. Empty when the document is already as requested. */
  changes: string[];
  /** Validation errors on the candidate. Non-empty means the write was refused. */
  errors: string[];
  warnings: string[];
  /** True when the file was written. */
  executed: boolean;
  /** True on a dry-run create: the ID is a prediction until the document is written. */
  idProvisional: boolean;
}

const IMMUTABLE = ["id", "doc_type", "initiative", "status"] as const;

// ── Frontmatter ─────────────────────────────────────────────────────────────

/** `[first, last)` line range of the frontmatter body, and the index of the closing fence. */
function frontmatterBounds(lines: string[]): { start: number; end: number } {
  if (lines[0] !== "---") throw new Error("document has no frontmatter");
  const end = lines.indexOf("---", 1);
  if (end < 0) throw new Error("document has an unterminated frontmatter block");
  return { start: 1, end };
}

interface KeyExtent {
  key: string;
  start: number;
  end: number;
}

/** Top-level keys and the line ranges they occupy, block sequences and mappings included. */
function keyExtents(fmLines: string[]): KeyExtent[] {
  const out: KeyExtent[] = [];
  for (let i = 0; i < fmLines.length; i++) {
    const m = /^([A-Za-z_][\w-]*):/.exec(fmLines[i]);
    if (!m) continue;
    let end = i + 1;
    while (end < fmLines.length && /^(\s+\S|\s*-\s|\s*$)/.test(fmLines[end])) end++;
    out.push({ key: m[1], start: i, end });
    i = end - 1;
  }
  return out;
}

/** One YAML line for a value: quoted scalar, bare number or boolean, or JSON flow for the rest. */
function yamlValue(key: string, value: unknown): string {
  if (typeof value === "string") return yamlString(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value) || (value && typeof value === "object")) {
    try {
      return JSON.stringify(value);
    } catch {
      throw new Error(`frontmatter.${key} is not serializable`);
    }
  }
  throw new Error(`frontmatter.${key} must be a string, number, boolean, array, or object (or null to remove it)`);
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(sortKeysDeep(a)) === JSON.stringify(sortKeysDeep(b));

/**
 * Apply a key patch to the frontmatter block by line, so keys the patch does not name
 * keep their text, order, and comments. A key whose value already equals the patch is
 * left untouched, so a no-op request changes nothing.
 */
function patchFrontmatter(content: string, patch: Record<string, unknown>, changes: string[]): string {
  const lines = content.split("\n");
  const { start, end } = frontmatterBounds(lines);
  const fmLines = lines.slice(start, end);
  const current = parseFrontmatter(content) ?? {};

  for (const [key, value] of Object.entries(patch)) {
    const extent = keyExtents(fmLines).find(e => e.key === key);
    if (value === null || value === undefined) {
      if (!extent) continue;
      fmLines.splice(extent.start, extent.end - extent.start);
      changes.push(`remove frontmatter.${key}`);
      continue;
    }
    if (extent && key in current && same(current[key], value)) continue;
    const line = `${key}: ${yamlValue(key, value)}`;
    if (extent) {
      fmLines.splice(extent.start, extent.end - extent.start, line);
      changes.push(`set frontmatter.${key}`);
    } else {
      fmLines.push(line);
      changes.push(`add frontmatter.${key}`);
    }
  }
  return [...lines.slice(0, start), ...fmLines, ...lines.slice(end)].join("\n");
}

/** Replace the `# ID: Title` heading when the title changes. */
function retitle(content: string, id: string, title: string): string {
  const re = new RegExp(`^# ${escapeForRegex(id)}: .*$`, "m");
  return re.test(content) ? content.replace(re, `# ${id}: ${title}`) : content;
}

// ── Sections ────────────────────────────────────────────────────────────────

/** Split `content` into its frontmatter block and its body. */
function splitBody(content: string): { head: string; body: string } {
  const lines = content.split("\n");
  const { end } = frontmatterBounds(lines);
  return { head: lines.slice(0, end + 1).join("\n"), body: lines.slice(end + 1).join("\n") };
}

interface Segment {
  heading: string | null;
  text: string;
}

function segmentsOf(body: string): Segment[] {
  const lines = body.split("\n");
  const headings = extractH2(body);
  const cut = (from: number, to: number): string => lines.slice(from, to).join("\n").replace(/\s+$/, "");
  if (!headings.length) return [{ heading: null, text: cut(0, lines.length) }];
  const out: Segment[] = [{ heading: null, text: cut(0, headings[0].line - 1) }];
  headings.forEach((h, i) => {
    const next = i + 1 < headings.length ? headings[i + 1].line - 1 : lines.length;
    out.push({ heading: h.text, text: cut(h.line - 1, next) });
  });
  return out;
}

function joinSegments(segments: Segment[]): string {
  return (
    segments
      .map(s => s.text)
      .filter(t => t.length > 0)
      .join("\n\n") + "\n"
  );
}

/** The content of a section below its heading line, trimmed. */
function sectionContent(text: string): string {
  return text.split("\n").slice(1).join("\n").trim();
}

const canonicalName = (name: string, contract: TemplateContract | undefined): string =>
  (contract ? canonicalize(name, contract) : name).toLowerCase();

/**
 * Replace, add, or remove H2 sections by heading. Matching is case-insensitive and
 * honors the type's heading aliases. A new section is appended after the last one.
 * Blocks are re-joined with one blank line between them.
 */
function patchSections(
  content: string,
  sections: Record<string, string | null>,
  contract: TemplateContract | undefined,
  changes: string[],
): string {
  const { head, body } = splitBody(content);
  const segments = segmentsOf(body);
  const find = (name: string): number =>
    segments.findIndex(s => s.heading !== null && canonicalName(s.heading, contract) === canonicalName(name, contract));

  for (const [name, markdown] of Object.entries(sections)) {
    const idx = find(name);
    if (markdown === null || markdown === undefined) {
      if (idx < 0) continue;
      segments.splice(idx, 1);
      changes.push(`remove section "${name}"`);
      continue;
    }
    if (typeof markdown !== "string")
      throw new Error(`section "${name}" must be a markdown string (or null to remove it)`);
    const next = markdown.trim();
    if (idx >= 0) {
      if (sectionContent(segments[idx].text) === next) continue;
      segments[idx] = {
        heading: segments[idx].heading,
        text: `## ${segments[idx].heading}\n\n${next}`.replace(/\s+$/, ""),
      };
      changes.push(`replace section "${segments[idx].heading}"`);
    } else {
      segments.push({ heading: name, text: `## ${name}\n\n${next}`.replace(/\s+$/, "") });
      changes.push(`add section "${name}"`);
    }
  }
  return `${head}\n\n${joinSegments(segments).replace(/^\n+/, "")}`;
}

// ── Format hook ─────────────────────────────────────────────────────────────

/**
 * Render `data` through the type's `format` hook into the body below the title, then
 * parse it back and require the round trip to return the same data. Pushes to
 * `errors` and returns the unchanged content when the hook is missing or disagrees.
 */
function formatBody(
  engine: Engine,
  content: string,
  filePath: string,
  data: Record<string, unknown>,
  hooks: HookRegistry | undefined,
  committable: ((absPath: string) => boolean) | undefined,
  changes: string[],
  errors: string[],
): string {
  const fm = parseFrontmatter(content) as Frontmatter;
  const docType = String(fm.doc_type);
  const docHooks = hooksFor(hooks, fm.initiative, fm.doc_type);
  if (!docHooks?.format) {
    errors.push(
      `no format hook is registered for ${docType} in "${String(fm.initiative)}"; pass sections instead of data`,
    );
    return content;
  }
  const attachments =
    typeof fm.initiative === "string"
      ? resolveAttachments({
          docPath: filePath,
          frontmatter: fm,
          initiativeRoot: initiativeDir(engine.sourceRoot, fm.initiative),
          workspaceRoot: engine.root,
          committable,
        }).attachments
      : {};
  const ctx: HookContext = {
    docType,
    id: String(fm.id),
    path: engine.relativePath(filePath),
    initiative: String(fm.initiative),
    workspaceRoot: engine.root,
    attachments: frozenClone(attachments),
  };

  let rendered: string;
  try {
    rendered = runFormatHook(docHooks.format, data, fm, ctx);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    return content;
  }
  const body = `# ${String(fm.id)}: ${String(fm.title)}\n\n${rendered.trim()}\n`;

  if (docHooks.parse) {
    let back: Record<string, unknown>;
    try {
      back = runParseHook(docHooks.parse, body, fm, ctx);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
      return content;
    }
    if (!same(JSON.parse(JSON.stringify(data)), back)) {
      errors.push(`hook format (${docType}): parse does not return the data that was formatted (round trip differs)`);
      return content;
    }
  }

  const { head, body: before } = splitBody(content);
  if (before.replace(/^\n+/, "") === body) return content;
  changes.push(`format body from data (hook format (${docType}))`);
  return `${head}\n\n${body}`;
}

// ── Upsert ──────────────────────────────────────────────────────────────────

function assertRequest(opts: UpsertOptions): void {
  if (opts.sections && opts.data) throw new Error("pass sections or data, not both");
  for (const key of IMMUTABLE) {
    if (opts.frontmatter && key in opts.frontmatter) {
      throw new Error(
        key === "status"
          ? "frontmatter.status cannot be set by upsert; use transition_status, which also relocates the file"
          : `frontmatter.${key} cannot be set by upsert`,
      );
    }
  }
  if (opts.data !== undefined && (!opts.data || typeof opts.data !== "object" || Array.isArray(opts.data))) {
    throw new Error("data must be a plain object");
  }
}

function assertHooksLoaded(hooks: HookRegistry | undefined): void {
  const broken = brokenHooksMessage(hooks);
  if (broken) throw new Error(`Cannot upsert while a hook module is broken — ${broken}`);
}

/** Apply the request to `base` and validate the result. Shared by create and update. */
function buildCandidate(
  engine: Engine,
  base: string,
  filePath: string,
  opts: UpsertOptions,
  hooks: HookRegistry | undefined,
  committable: ((absPath: string) => boolean) | undefined,
): { content: string; changes: string[]; errors: string[]; warnings: string[] } {
  const changes: string[] = [];
  const errors: string[] = [];
  let content = base;

  const patch: Record<string, unknown> = { ...opts.frontmatter };
  if (opts.id && opts.title !== undefined) patch.title = opts.title;
  content = patchFrontmatter(content, patch, changes);
  const fm = parseFrontmatter(content);
  if (!fm) throw new Error("the patched frontmatter does not parse");
  if (changes.includes("set frontmatter.title")) content = retitle(content, String(fm.id), String(fm.title));

  if (opts.sections) {
    const contract = typeBlock(engine.config, String(fm.doc_type))?.template;
    content = patchSections(content, opts.sections, contract, changes);
  } else if (opts.data) {
    content = formatBody(engine, content, filePath, opts.data, hooks, committable, changes, errors);
  }

  const validation = validateSourceDocument(engine, {
    filePath,
    content,
    hooks,
    committable,
    validInitiatives: getInitiativeSlugs(engine),
  });
  errors.push(...validation.errors);
  return { content, changes, errors, warnings: validation.warnings };
}

async function commit(engine: Engine, filePath: string, content: string): Promise<void> {
  await writeFile(filePath, content, "utf-8");
  invalidateCache(engine);
  invalidateIndex(engine);
}

export async function upsertDocument(engine: Engine, opts: UpsertOptions): Promise<UpsertResult> {
  assertRequest(opts);
  const hooks = opts.hooks ?? engine.hooks;
  const committable = opts.committable ?? engine.committable;
  assertHooksLoaded(hooks);
  const execute = opts.execute ?? false;

  if (opts.id) {
    if (opts.type || opts.initiative)
      throw new Error("type and initiative apply to create only; drop id to create a document");
    // An update patches the file as it is on disk. The document cache can be up to
    // 30 seconds older than an edit made outside the engine, and patching the cached
    // text would write that edit away.
    invalidateCache(engine);
    const entry = await getDocumentById(engine, opts.id);
    if (!entry) throw new Error(`Document not found: ${opts.id}`);
    const c = buildCandidate(engine, entry.raw, entry.path, opts, hooks, committable);
    const result: UpsertResult = {
      action: "update",
      id: entry.id,
      filePath: entry.path,
      ...c,
      executed: false,
      idProvisional: false,
    };
    if (execute && !c.errors.length && c.changes.length) {
      await commit(engine, entry.path, c.content);
      result.executed = true;
    }
    return result;
  }

  if (!opts.type || !opts.initiative || !opts.title) {
    throw new Error("create needs type, initiative, and title (pass id to update an existing document)");
  }
  const scaffoldOpts = { type: opts.type, name: opts.name, initiative: opts.initiative, title: opts.title };
  const preview = await scaffoldDocument(engine, { ...scaffoldOpts, execute: false });
  const c = buildCandidate(engine, preview.content, preview.filePath, opts, hooks, committable);
  const result: UpsertResult = {
    action: "create",
    id: preview.id,
    filePath: preview.filePath,
    ...c,
    changes: [`create ${preview.id}`, ...c.changes],
    executed: false,
    idProvisional: true,
  };
  if (!execute || c.errors.length) return result;

  // Claim the ID through the scaffold's exclusive write, then replace the template
  // with the candidate. A racing writer can move the sequence between preview and
  // claim, in which case the candidate is rebuilt on the claimed ID.
  const claim = await scaffoldDocument(engine, { ...scaffoldOpts, execute: true });
  const final =
    claim.id === preview.id ? c : buildCandidate(engine, claim.content, claim.filePath, opts, hooks, committable);
  await commit(engine, claim.filePath, final.content);
  return {
    ...result,
    id: claim.id,
    filePath: claim.filePath,
    ...final,
    changes: [`create ${claim.id}`, ...final.changes],
    executed: true,
    idProvisional: false,
  };
}
