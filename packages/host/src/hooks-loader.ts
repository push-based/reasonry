/**
 * Hook module loader — the one place that turns a manifest's `hooks`
 * path into code. It lives in the host layer, outside the core, and only the
 * maintainer-side surfaces call it: `check`, the write-time guard, and the keeper
 * server's `validate` and `rebuild_graph` tools. The Reader server has no import
 * path to this file (asserted by scripts/__tests__/boundary.test.ts).
 *
 * The registry is rebuilt on every call. Manifest loads are stamp-cached by the
 * kernel, and `import()` is cached by URL, so a rebuild is cheap; and because the URL
 * carries a hash of the module's contents, an edited module re-imports in a
 * long-running server without a restart. Helper files the module imports keep their
 * own URLs and stay cached: a multi-file hook needs a server restart to pick up an
 * edited helper.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  assertHookModuleShape,
  type HookModule,
  type HookRegistry,
  type InitiativeHooks,
} from "@push-based/wikiphant-core/features/hooks/contract.js";
import { INITIATIVE_CONFIG_FILE } from "@push-based/wikiphant-core/kernel/config/layout.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { getInitiativeSlugs } from "@push-based/wikiphant-core/kernel/fs/walk.js";
import { committableFor } from "./git.js";
import { typeNames } from "@push-based/wikiphant-core/kernel/config/types.js";

export interface LoadHookRegistryOptions {
  /** When supplied, a module git would not commit is a broken entry. */
  committable?: (absPath: string) => boolean;
}

function isInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (!isAbsolute(rel) && rel.split(sep)[0] !== "..");
}

function rawHooksKey(manifestPath: string): boolean {
  try {
    const parsed: unknown = JSON.parse(readFileSync(manifestPath, "utf-8"));
    return !!parsed && typeof parsed === "object" && !Array.isArray(parsed) && "hooks" in parsed;
  } catch {
    return false;
  }
}

function errorText(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

/** Import a module by path; the content hash in the URL defeats the ESM module cache on edit. */
async function importFresh(absPath: string): Promise<unknown> {
  const hash = createHash("sha256").update(readFileSync(absPath)).digest("hex").slice(0, 16);
  const url = `${pathToFileURL(absPath).href}?h=${hash}`;
  return import(/* @vite-ignore */ url);
}

export async function loadHookRegistry(engine: Engine, opts: LoadHookRegistryOptions = {}): Promise<HookRegistry> {
  const registry: HookRegistry = new Map();
  const docTypes = typeNames(engine.config);

  for (const slug of getInitiativeSlugs(engine)) {
    const initiativeDir = join(engine.sourceRoot, slug);
    const manifestPath = join(initiativeDir, INITIATIVE_CONFIG_FILE);
    const load = engine.manifest(slug);

    const entry: InitiativeHooks = {
      slug,
      modulePath: null,
      state: "loaded",
      diagnostics: [],
      warnings: [],
      hooks: {},
    };
    const broken = (why: string): void => {
      entry.state = "broken";
      entry.diagnostics.push(why);
      registry.set(slug, entry);
    };

    if (load.state === "invalid") {
      // The manifest degraded to its charter fallback, which carries no hooks. If the
      // author declared some, silently running without them is the failure mode this
      // whole design exists to prevent.
      if (rawHooksKey(manifestPath))
        broken("initiative.json is invalid, so its hooks were not loaded — fix the manifest first");
      continue;
    }
    const declared = load.config?.hooks;
    if (typeof declared !== "string" || !declared) continue;

    const abs = resolve(initiativeDir, declared);
    if (!isInside(initiativeDir, abs)) {
      broken(`hooks path "${declared}" escapes the initiative directory`);
      continue;
    }
    if (!existsSync(abs)) {
      broken(`hooks module not found: "${declared}" (resolved to ${abs})`);
      continue;
    }
    if (!statSync(abs).isFile()) {
      broken(`hooks path "${declared}" must be a file, not a directory`);
      continue;
    }
    if (opts.committable && !opts.committable(abs)) {
      broken(`hooks module "${declared}" is not a file git would commit (ignored or excluded)`);
      continue;
    }

    let mod: unknown;
    try {
      mod = await importFresh(abs);
    } catch (err) {
      broken(`hooks module "${declared}" failed to import: ${errorText(err)}`);
      continue;
    }

    let hooks: HookModule;
    try {
      hooks = assertHookModuleShape((mod as { default?: unknown }).default);
    } catch (err) {
      broken(`hooks module "${declared}": ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }

    for (const key of Object.keys(hooks)) {
      if (!docTypes.includes(key)) {
        entry.warnings.push(
          `hooks module "${declared}": entry "${key}" is not a configured document type (known: ${docTypes.join(", ")})`,
        );
      }
    }
    entry.modulePath = abs;
    entry.hooks = hooks;
    registry.set(slug, entry);
  }

  return registry;
}

export interface WorkspaceHooks {
  registry: HookRegistry;
  committable?: (absPath: string) => boolean;
  /** Host-level advisories, such as the tracking rule not being enforceable. */
  warnings: string[];
}

/**
 * Load the served workspace's hooks and git predicate from the kernel's config and
 * manifest loaders. The git warning is raised only when a hook module is declared,
 * so a workspace using neither hooks nor attachments stays quiet.
 */
export async function loadWorkspaceHooks(engine: Engine): Promise<WorkspaceHooks> {
  const { predicate, warning } = committableFor(engine.sourceRoot);
  const registry = await loadHookRegistry(engine, { committable: predicate });
  const warnings: string[] = [];
  if (warning && registry.size > 0) warnings.push(warning);
  return { registry, committable: predicate, warnings };
}
