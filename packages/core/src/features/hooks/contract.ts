/**
 * Instance hook contract (RFC-KI-0038).
 *
 * An initiative may declare a hook module in its initiative.json:
 *
 *   { "hooks": "hooks/index.mjs" }          // path relative to the initiative directory
 *
 * The module default-exports one entry per document type, each carrying an optional
 * `validate`, an optional `parse`, and an optional `format` hook:
 *
 *   export default {
 *     evidence: {
 *       validate: (frontmatter, ctx) => [{ severity: "error", message: "...", field: "x" }],
 *       // or a Zod-like schema: anything with a `safeParse` method
 *       parse: (body, frontmatter, ctx) => ({ ...structured data... }),
 *       format: (data, frontmatter, ctx) => "## Result\n\n| ... |",
 *     },
 *   };
 *
 * `validate` runs inside the source validation core after the engine's own schema
 * passes, wherever that core runs (`pnpm run check`, the `validate` tool, the write-time
 * guard). `parse` runs inside the graph build and its output lands on the document's
 * node under `ext.parsed`. Both are synchronous and receive a deep-frozen clone of the
 * frontmatter, so a hook cannot change what the engine's own rules and edge extraction
 * read afterwards.
 *
 * This module is the public contract a hook author imports from. It carries no engine
 * state: it never reads the config, the workspace root, or the process. The loader that
 * finds and imports a hook module from disk lives outside the core (host/hooks-loader.ts).
 */

import type { AttachmentRecord, Frontmatter } from "../../kernel/types.js";

/** The engine's pinned Zod, re-exported so a hook module needs no dependency of its own. */
export { z } from "zod";
/** The attachment record a hook reads from `ctx.attachments` (RFC-KI-0039). */
export type { AttachmentRecord, AttachmentLoad } from "../../kernel/types.js";

// ── Hook shapes ─────────────────────────────────────────────────────────────

export interface HookIssue {
  severity: "error" | "warning";
  message: string;
  /** Frontmatter field the issue is about, when there is one. */
  field?: string;
}

export interface HookContext {
  docType: string;
  id: string;
  /** Workspace-relative path of the document. */
  path: string;
  initiative: string;
  workspaceRoot: string;
  /**
   * One record per attachment, keyed by filename or declared key, deep-frozen. An
   * eager record carries parsed content under `data`; a lazy record is a link only.
   */
  attachments: Readonly<Record<string, AttachmentRecord>>;
}

/** Anything with a Zod-style `safeParse` — a Zod v3 or v4 schema, or a hand-rolled one. */
export interface SafeParseLike {
  safeParse(value: unknown): {
    success: boolean;
    error?: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }> };
  };
}

export type ValidateFn = (frontmatter: Frontmatter, ctx: HookContext) => HookIssue[] | void;
export type ValidateHook = ValidateFn | SafeParseLike;
export type ParseHook = (body: string, frontmatter: Frontmatter, ctx: HookContext) => Record<string, unknown>;
/**
 * The inverse of `parse`: render structured data as the body markdown below the
 * title heading. `upsert_document` calls it when a caller supplies `data`, then runs
 * `parse` over the result and refuses the write unless the data comes back equal.
 */
export type FormatHook = (data: Record<string, unknown>, frontmatter: Frontmatter, ctx: HookContext) => string;

export interface DocTypeHooks {
  validate?: ValidateHook;
  parse?: ParseHook;
  format?: FormatHook;
}

/** A hook module's default export: one entry per document type. */
export type HookModule = Record<string, DocTypeHooks>;

// ── Registry (what the loader produces and the cores consume) ───────────────

export type HookState = "absent" | "loaded" | "broken";

export interface InitiativeHooks {
  slug: string;
  /** Absolute path of the declared module, or null when the manifest declares none. */
  modulePath: string | null;
  state: HookState;
  /** Why the module could not be used. Non-empty only when state is "broken". */
  diagnostics: string[];
  /** Advisory findings that do not block loading (for example an unknown doc_type key). */
  warnings: string[];
  hooks: HookModule;
}

/** Keyed by initiative slug. An initiative with no entry has no hooks. */
export type HookRegistry = Map<string, InitiativeHooks>;

export function hasBrokenHooks(registry: HookRegistry | undefined): boolean {
  if (!registry) return false;
  for (const entry of registry.values()) if (entry.state === "broken") return true;
  return false;
}

/** Every broken entry as `slug: diagnostics`, joined, or null when none is broken. */
export function brokenHooksMessage(registry: HookRegistry | undefined): string | null {
  if (!hasBrokenHooks(registry)) return null;
  return [...registry!.values()]
    .filter(e => e.state === "broken")
    .map(e => `${e.slug}: ${e.diagnostics.join("; ")}`)
    .join(" | ");
}

export function hooksFor(
  registry: HookRegistry | undefined,
  initiative: unknown,
  docType: unknown,
): DocTypeHooks | null {
  if (!registry || typeof initiative !== "string" || typeof docType !== "string") return null;
  const entry = registry.get(initiative);
  if (!entry || entry.state !== "loaded") return null;
  return entry.hooks[docType] ?? null;
}

// ── Running hooks ───────────────────────────────────────────────────────────

export interface HookRunResult {
  errors: string[];
  warnings: string[];
}

function isSafeParseLike(v: unknown): v is SafeParseLike {
  return !!v && typeof v === "object" && typeof (v as { safeParse?: unknown }).safeParse === "function";
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

/** Deep-freeze a structured clone so a hook can read everything and change nothing. */
export function frozenClone<T>(value: T): T {
  return deepFreeze(structuredClone(value));
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

/**
 * Run a `validate` hook and normalize whatever it produces into prefixed messages.
 * A thrown error, a non-array return, or a malformed issue is itself one error: a hook
 * that misbehaves must be visible, never silently skipped.
 */
export function runValidateHook(hook: ValidateHook, frontmatter: Frontmatter, ctx: HookContext): HookRunResult {
  const prefix = `hook validate (${ctx.docType})`;
  const out: HookRunResult = { errors: [], warnings: [] };
  const fm = frozenClone(frontmatter);

  if (isSafeParseLike(hook)) {
    let result: ReturnType<SafeParseLike["safeParse"]>;
    try {
      result = hook.safeParse(fm);
    } catch (err) {
      out.errors.push(`${prefix} threw: ${errorMessage(err)}`);
      return out;
    }
    if (!result.success) {
      const issues = result.error?.issues ?? [];
      if (!issues.length) out.errors.push(`${prefix}: schema rejected the frontmatter`);
      for (const issue of issues) {
        const field = issue.path.map(p => String(p)).join(".");
        out.errors.push(field ? `${prefix}: ${field}: ${issue.message}` : `${prefix}: ${issue.message}`);
      }
    }
    return out;
  }

  let issues: unknown;
  try {
    issues = hook(fm, ctx);
  } catch (err) {
    out.errors.push(`${prefix} threw: ${errorMessage(err)}`);
    return out;
  }
  if (issues === undefined || issues === null) return out;
  if (!Array.isArray(issues)) {
    out.errors.push(`${prefix}: returned ${typeof issues} instead of an array of issues`);
    return out;
  }
  for (const issue of issues) {
    if (!issue || typeof issue !== "object" || typeof (issue as HookIssue).message !== "string") {
      out.errors.push(`${prefix}: returned a malformed issue (expected { severity, message, field? })`);
      continue;
    }
    const { severity, message, field } = issue as HookIssue;
    const text = field ? `${prefix}: ${field}: ${message}` : `${prefix}: ${message}`;
    if (severity === "warning") out.warnings.push(text);
    else if (severity === "error") out.errors.push(text);
    else out.errors.push(`${prefix}: issue has unknown severity "${String(severity)}" (${message})`);
  }
  return out;
}

/** Recursively sort object keys so equal data serializes to equal bytes. */
export function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = sortKeysDeep((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/**
 * Run a `parse` hook and return graph-ready data: a plain object, JSON round-tripped
 * (drops `undefined`, rejects BigInt and cycles) and key-sorted, so graph.json is
 * byte-stable across rebuilds. Throws with the hook named on any failure; the caller
 * decides whether that is an error on the document (validation) or a failed build.
 */
export function runParseHook(
  hook: ParseHook,
  body: string,
  frontmatter: Frontmatter,
  ctx: HookContext,
): Record<string, unknown> {
  const prefix = `hook parse (${ctx.docType})`;
  let result: unknown;
  try {
    result = hook(body, frozenClone(frontmatter), ctx);
  } catch (err) {
    throw new Error(`${prefix} threw: ${errorMessage(err)}`, { cause: err });
  }
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw new Error(
      `${prefix}: returned ${Array.isArray(result) ? "an array" : typeof result} instead of a plain object`,
    );
  }
  let json: string;
  try {
    json = JSON.stringify(result);
  } catch (err) {
    throw new Error(`${prefix}: output is not JSON-serializable (${errorMessage(err)})`, { cause: err });
  }
  return sortKeysDeep(JSON.parse(json)) as Record<string, unknown>;
}

/**
 * Run a `format` hook and return the body it rendered. Throws with the hook named
 * when it throws or returns anything but a string.
 */
export function runFormatHook(
  hook: FormatHook,
  data: Record<string, unknown>,
  frontmatter: Frontmatter,
  ctx: HookContext,
): string {
  const prefix = `hook format (${ctx.docType})`;
  let result: unknown;
  try {
    result = hook(frozenClone(data), frozenClone(frontmatter), ctx);
  } catch (err) {
    throw new Error(`${prefix} threw: ${errorMessage(err)}`, { cause: err });
  }
  if (typeof result !== "string") {
    throw new Error(`${prefix}: returned ${typeof result} instead of a string`);
  }
  return result;
}

// ── Module shape ────────────────────────────────────────────────────────────

/**
 * Check a loaded module's default export against the contract and return it typed.
 * Throws with a message that names the offending key, so the loader can attribute it
 * to the manifest that declared the module.
 */
export function assertHookModuleShape(mod: unknown): HookModule {
  if (!mod || typeof mod !== "object" || Array.isArray(mod)) {
    throw new Error(
      `default export must be an object keyed by doc_type, got ${Array.isArray(mod) ? "an array" : typeof mod}`,
    );
  }
  const out: HookModule = {};
  for (const [docType, entry] of Object.entries(mod as Record<string, unknown>)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`entry "${docType}" must be an object with optional validate, parse, and format hooks`);
    }
    const { validate, parse, format } = entry as Record<string, unknown>;
    if (validate !== undefined && typeof validate !== "function" && !isSafeParseLike(validate)) {
      throw new Error(`entry "${docType}".validate must be a function or an object with safeParse`);
    }
    if (parse !== undefined && typeof parse !== "function") {
      throw new Error(`entry "${docType}".parse must be a function`);
    }
    if (format !== undefined && typeof format !== "function") {
      throw new Error(`entry "${docType}".format must be a function`);
    }
    const hooks: DocTypeHooks = {};
    if (validate !== undefined) hooks.validate = validate as ValidateHook;
    if (parse !== undefined) hooks.parse = parse as ParseHook;
    if (format !== undefined) hooks.format = format as FormatHook;
    out[docType] = hooks;
  }
  return out;
}
