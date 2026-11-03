/**
 * Attachments (RFC-KI-0038, RFC-KI-0039): a document may name local files and http(s)
 * URLs. The graph build writes one record per entry on the document's node, and the
 * registered validator receives the same records through the hook context.
 *
 *   attachments:
 *     - ../attachments/parcel-1234.json          # local JSON: parsed and embedded
 *     - ../attachments/scan.pdf                  # any other local file: a link
 *     - { path: ../attachments/export.json, load: lazy }   # JSON kept as a link
 *     - { url: https://example.org/records/442, key: register-442, name: Register entry 442 }
 *
 * Paths are relative to the document. A local file must stay inside the document's
 * initiative directory, be a regular file, and, when the host supplies the predicate,
 * be a file git would commit. An `eager` entry (the default for a file whose media type
 * has a loader, which today means JSON) is read at build time, must stay under the size
 * cap (graph.json is re-read on every query), and lands under `data`. A `lazy` entry is
 * never read: the record carries the path or URL, a media type, and a size from a stat.
 * The build never touches the network. Every failure names the entry, and the caller
 * decides whether that is an error on the document (validation) or a failed build.
 *
 * This module is synchronous on purpose: the graph's node builder is synchronous, and
 * the validation core can call a synchronous helper from its async loop.
 */

import { readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import type { AttachmentLoad, AttachmentRecord, Frontmatter } from "../../kernel/types.js";

/** Largest attachment the build will read and embed. Lazy entries have no cap. */
export const MAX_ATTACHMENT_BYTES = 1024 * 1024;

/** Media type for a file whose extension the built-in table does not know. */
export const DEFAULT_MEDIA_TYPE = "application/octet-stream";

// ── Media types and loaders ─────────────────────────────────────────────────

const MEDIA_TYPES: Readonly<Record<string, string>> = {
  ".json": "application/json",
  ".geojson": "application/geo+json",
  ".csv": "text/csv",
  ".tsv": "text/tab-separated-values",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".xml": "application/xml",
  ".html": "text/html",
  ".htm": "text/html",
  ".yaml": "application/yaml",
  ".yml": "application/yaml",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".zip": "application/zip",
};

/** Media type derived from a path's extension, case-insensitively; see DEFAULT_MEDIA_TYPE. */
export function mediaTypeFor(path: string): string {
  return MEDIA_TYPES[extname(path).toLowerCase()] ?? DEFAULT_MEDIA_TYPE;
}

function parseJson(buf: Buffer): unknown {
  let text = buf.toString("utf-8");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return JSON.parse(text);
}

/**
 * Loaders keyed by media type: what an `eager` entry is parsed with. The effective
 * media type decides, so `media_type:` in the long form can make a `.geojson` embed
 * or keep a `.json` as a link.
 */
const LOADERS: Readonly<Record<string, (buf: Buffer) => unknown>> = { "application/json": parseJson };

// ── Declared entries ────────────────────────────────────────────────────────

const ENTRY_KEYS: ReadonlySet<string> = new Set(["path", "url", "key", "name", "media_type", "load"]);
const MEDIA_TYPE_RE = /^[\w.+-]+\/[\w.+-]+$/;

interface DeclaredAttachment {
  target: { kind: "file"; path: string } | { kind: "url"; url: string };
  key?: string;
  name?: string;
  media_type?: string;
  load?: AttachmentLoad;
}

interface NormalizedEntry {
  /** The path or URL as written, or `attachments[<i>]` when the entry has neither. */
  label: string;
  decl: DeclaredAttachment | null;
  error: string | null;
}

/** What an error about an entry starts with. */
const prefixFor = (label: string): string => (label.startsWith("attachments[") ? label : `attachment "${label}"`);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function nonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}

/** The local path an entry declares, if any: a string entry, or an object with `path`. */
function declaredFilePath(entry: unknown): string | null {
  if (nonEmptyString(entry)) return entry;
  if (isPlainObject(entry) && nonEmptyString(entry.path)) return entry.path;
  return null;
}

/** Turn a frontmatter entry, string or object, into one declared shape or one error. */
function normalizeEntry(entry: unknown, index: number): NormalizedEntry {
  if (nonEmptyString(entry)) return { label: entry, decl: { target: { kind: "file", path: entry } }, error: null };
  if (!isPlainObject(entry)) {
    return {
      label: `attachments[${index}]`,
      decl: null,
      error: "must be a non-empty path string or an object with path or url",
    };
  }

  const label = nonEmptyString(entry.path)
    ? entry.path
    : nonEmptyString(entry.url)
      ? entry.url
      : `attachments[${index}]`;
  const fail = (error: string): NormalizedEntry => ({ label, decl: null, error });

  const unknown = Object.keys(entry).find(k => !ENTRY_KEYS.has(k));
  if (unknown !== undefined) return fail(`unknown key "${unknown}"`);
  if ((entry.path !== undefined) === (entry.url !== undefined)) return fail("exactly one of path or url is required");
  for (const field of ["path", "url", "key", "name", "media_type"] as const) {
    if (entry[field] !== undefined && !nonEmptyString(entry[field])) return fail(`${field} must be a non-empty string`);
  }
  if (entry.load !== undefined && entry.load !== "eager" && entry.load !== "lazy") {
    // oxlint-disable-next-line typescript/no-base-to-string -- echoes whatever the manifest held
    return fail(`load "${String(entry.load)}" is not supported (use eager or lazy)`);
  }
  if (entry.media_type !== undefined && !MEDIA_TYPE_RE.test(entry.media_type as string)) {
    // oxlint-disable-next-line typescript/no-base-to-string -- echoes whatever the manifest held
    return fail(`media_type "${String(entry.media_type)}" is not a type/subtype media type`);
  }
  if (entry.url !== undefined && entry.key === undefined) return fail("url entries need a key");

  const decl: DeclaredAttachment = {
    target:
      entry.path !== undefined
        ? { kind: "file", path: entry.path as string }
        : { kind: "url", url: entry.url as string },
  };
  if (entry.key !== undefined) decl.key = entry.key as string;
  if (entry.name !== undefined) decl.name = entry.name as string;
  if (entry.media_type !== undefined) decl.media_type = entry.media_type as string;
  if (entry.load !== undefined) decl.load = entry.load;
  return { label, decl, error: null };
}

/** Keys in the caller's fixed order, undefined ones dropped, so equal inputs serialize to equal bytes. */
const record = (fields: Record<string, unknown>): AttachmentRecord =>
  Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as unknown as AttachmentRecord;

// ── Resolution ──────────────────────────────────────────────────────────────

export interface ResolveAttachmentsOptions {
  /** Absolute path of the document. */
  docPath: string;
  frontmatter: Frontmatter;
  /** Absolute path of the initiative directory the document belongs to. */
  initiativeRoot: string;
  /** Absolute workspace root; file records carry `path` relative to it. */
  workspaceRoot: string;
  /** When supplied, a local file it rejects is an error. */
  committable?: (absPath: string) => boolean;
}

export interface ResolvedAttachments {
  /** One record per accepted entry, keyed by filename or declared key, in declaration order. */
  attachments: Record<string, AttachmentRecord>;
  /** Lexical absolute paths of every accepted local file, eager or lazy. URLs never appear. */
  paths: string[];
  errors: string[];
}

const EMPTY: ResolvedAttachments = { attachments: {}, paths: [], errors: [] };

/** True when `path` is `root` or lives below it (both already resolved). */
function isInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (!isAbsolute(rel) && rel.split(sep)[0] !== "..");
}

function realpathOrNull(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/**
 * The local paths a document declares, resolved lexically (no existence or containment
 * check). Used by the graph fingerprint so an edited file makes the graph stale, and by
 * callers that only need the path list. URL entries are not files and are skipped.
 */
export function declaredAttachmentPaths(docPath: string, frontmatter: Frontmatter): string[] {
  const declared = frontmatter.attachments;
  if (!Array.isArray(declared)) return [];
  const dir = dirname(docPath);
  return declared
    .map(declaredFilePath)
    .filter((p): p is string => p !== null)
    .map(p => resolve(dir, p));
}

export function resolveAttachments(opts: ResolveAttachmentsOptions): ResolvedAttachments {
  const declared = opts.frontmatter.attachments;
  if (declared === undefined) return { attachments: {}, paths: [], errors: [] };
  if (!Array.isArray(declared)) {
    return { ...EMPTY, errors: ["attachments must be an array of paths or { path | url } objects"] };
  }
  if (declared.length === 0) return { attachments: {}, paths: [], errors: [] };

  // Containment is checked on the document's directory, not the file, so a document
  // that does not exist yet (an upsert preview) resolves its attachments too.
  const root = realpathOrNull(opts.initiativeRoot);
  const doc = realpathOrNull(dirname(opts.docPath));
  if (!root || !doc || !isInside(root, doc)) {
    return {
      ...EMPTY,
      errors: [`attachments require the document to live in its initiative's directory (${opts.initiativeRoot})`],
    };
  }

  const errors: string[] = [];
  const attachments: Record<string, AttachmentRecord> = {};
  const paths: string[] = [];
  const seenFiles = new Map<string, string>();
  const seenUrls = new Map<string, string>();
  const docDir = dirname(opts.docPath);

  declared.forEach((entry, index) => {
    const norm = normalizeEntry(entry, index);
    const fail = (why: string): void => {
      errors.push(`${prefixFor(norm.label)}: ${why}`);
    };
    if (norm.error !== null || norm.decl === null) {
      fail(norm.error ?? "invalid entry");
      return;
    }
    const decl = norm.decl;

    /** Key checks shared by both kinds; returns the key, or null after reporting. */
    const acceptKey = (key: string): string | null => {
      if (key === "__proto__") {
        fail('key "__proto__" is reserved');
        return null;
      }
      if (Object.hasOwn(attachments, key)) {
        fail(`key "${key}" is already attached by another entry`);
        return null;
      }
      return key;
    };

    if (decl.target.kind === "url") {
      const { url } = decl.target;
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        fail("not a valid URL");
        return;
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        fail("only http and https URLs can be attached");
        return;
      }
      if (parsed.username || parsed.password) {
        fail("URL must not carry credentials");
        return;
      }
      if (decl.load === "eager") {
        fail("URLs are never fetched (load must be lazy)");
        return;
      }
      const mediaType = decl.media_type ?? mediaTypeFor(parsed.pathname);
      const key = acceptKey(decl.key as string);
      if (key === null) return;
      const prior = seenUrls.get(parsed.href);
      if (prior !== undefined) {
        fail(`same URL as "${prior}"`);
        return;
      }

      attachments[key] = record({ kind: "url", url, name: decl.name, media_type: mediaType, load: "lazy" });
      seenUrls.set(parsed.href, norm.label);
      return;
    }

    const { path } = decl.target;
    if (path.includes("\0") || path.includes("\\")) {
      fail("path contains a forbidden character");
      return;
    }
    if (isAbsolute(path) || /^[A-Za-z]:/.test(path)) {
      fail("path must be relative to the document");
      return;
    }

    const lexical = resolve(docDir, path);
    const real = realpathOrNull(lexical);
    if (!real) {
      fail("file not found");
      return;
    }
    if (!isInside(root, real)) {
      fail("resolves outside the initiative directory");
      return;
    }

    let bytes: number;
    try {
      const st = statSync(real);
      if (!st.isFile()) {
        fail("not a regular file");
        return;
      }
      bytes = st.size;
    } catch {
      fail("file not found");
      return;
    }

    if (opts.committable && !opts.committable(real)) {
      fail("git would not commit this file (ignored or excluded)");
      return;
    }

    const mediaType = decl.media_type ?? mediaTypeFor(path);
    const loader = LOADERS[mediaType] as ((buf: Buffer) => unknown) | undefined;
    const load: AttachmentLoad = decl.load ?? (loader === undefined ? "lazy" : "eager");
    if (load === "eager" && loader === undefined) {
      fail(`no loader for ${mediaType}`);
      return;
    }
    if (load === "eager" && bytes > MAX_ATTACHMENT_BYTES) {
      fail(`${bytes} bytes exceeds the ${MAX_ATTACHMENT_BYTES}-byte cap`);
      return;
    }

    const key = acceptKey(decl.key ?? basename(path));
    if (key === null) return;
    const prior = seenFiles.get(real);
    if (prior !== undefined) {
      fail(`resolves to the same file as "${prior}"`);
      return;
    }

    let data: unknown;
    if (load === "eager" && loader) {
      try {
        data = loader(readFileSync(real));
      } catch (err) {
        fail(`not valid JSON (${err instanceof Error ? err.message : String(err)})`);
        return;
      }
    }

    attachments[key] = record({
      kind: "file",
      path: relative(opts.workspaceRoot, lexical),
      name: decl.name,
      media_type: mediaType,
      bytes,
      load,
      data,
    });
    paths.push(lexical);
    seenFiles.set(real, norm.label);
  });

  return { attachments, paths, errors };
}
