/**
 * The engine handle: one workspace, its resolved config, and every cache derived from
 * it. Core functions take an engine as their first parameter and read nothing from the
 * process — no cwd, no argv, no module-level state — so two engines over two
 * workspaces can live in one process, and a test needs no fork to isolate them.
 *
 * What the handle owns:
 *   - `config`, resolved once at creation (a changed wikiphant.config.json needs a new
 *     engine, as it needed a restart before).
 *   - the manifest cache (stamp-revalidated per slug) and the ID patterns memoized
 *     from the manifests' prefixes, dropped together whenever a manifest load is
 *     invalidated.
 *   - feature-owned caches, kept in `slot`s so the kernel never learns their shapes.
 *   - the instance hooks and the git predicate the host loaded (Q-KI-0038), as
 *     defaults the cores read when a call does not override them.
 */

import { existsSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { HookRegistry } from "../features/hooks/contract.js";
import { ManifestCache, type InitiativeConfigLoad } from "./config/manifest.js";
import { resolveConfig, type ResolvedConfig } from "./config/resolve.js";
import { GRAPH_FILE, listInitiativeSlugs, reportsDir } from "./config/layout.js";
import type { InitiativeConfig } from "./config/schema.js";
import { deriveIdPatterns, type IdPatterns } from "./doc/id-patterns.js";

export interface EngineOptions {
  /** Workspace root. Resolved to absolute; never realpath'd. */
  root: string;
  /** Raw file config (parsed JSON), pre-schema. Required: the engine has no defaults. */
  config: unknown;
  /** Where the config came from, for error messages. Default: "wikiphant.config.json". */
  configSource?: string;
  /** Instance hooks loaded by the host. Default: none. */
  hooks?: HookRegistry;
  /** Files git would commit, supplied by the host. Default: everything. */
  committable?: (absPath: string) => boolean;
  /** When a workspace-relative file last changed in git, supplied by the host. Default: never known. */
  lastChanged?: (relPath: string) => string | undefined;
  /** Whether a workspace-relative file has changes git hasn't committed, supplied by the host. Default: never. */
  uncommitted?: (relPath: string) => boolean;
}

export interface Engine {
  readonly root: string;
  readonly config: ResolvedConfig;
  readonly sourceRoot: string;
  readonly reportsRoot: string;
  readonly graphPath: string;
  readonly hooks: HookRegistry;
  readonly committable: (absPath: string) => boolean;
  /** When a workspace-relative file last changed in git (ISO date-time), if the host knows. */
  readonly lastChanged: (relPath: string) => string | undefined;
  /** Whether a workspace-relative file has uncommitted changes or is untracked, if the host knows. */
  readonly uncommitted: (relPath: string) => boolean;
  /** The wiki root when the directory exists, else null; checked at call time. */
  wikiRoot(): string | null;
  relativePath(absPath: string): string;
  resolvePath(...paths: string[]): string;
  /** An initiative's manifest load, cached and stamp-revalidated. */
  manifest(slug: string): InitiativeConfigLoad;
  manifestConfig(slug: string): InitiativeConfig | null;
  /** ID patterns derived from every initiative's prefix; memoized until a manifest changes. */
  idPatterns(): IdPatterns;
  /** A per-engine cache owned by a feature module; `init` runs once per engine lifetime. */
  slot<T>(key: symbol, init: () => T): T;
  /** Drop the manifest cache and the ID patterns (after a manifest is rewritten). */
  invalidateManifests(): void;
  /** Drop every cache: manifests, ID patterns, and all slots. */
  invalidate(): void;
}

export function createEngine(opts: EngineOptions): Engine {
  const root = resolve(opts.root);
  const config = resolveConfig(root, opts.config, opts.configSource);
  const sourceRoot = config.roots.source;
  const slots = new Map<symbol, unknown>();
  let idPatterns: IdPatterns | null = null;
  const manifests = new ManifestCache(sourceRoot, () => {
    idPatterns = null;
  });

  return {
    root,
    config,
    sourceRoot,
    reportsRoot: reportsDir(sourceRoot),
    graphPath: join(root, GRAPH_FILE),
    hooks: opts.hooks ?? new Map(),
    committable: opts.committable ?? (() => true),
    lastChanged: opts.lastChanged ?? (() => undefined),
    uncommitted: opts.uncommitted ?? (() => false),
    wikiRoot: () => (existsSync(config.roots.wiki) ? config.roots.wiki : null),
    relativePath: absPath => relative(root, absPath),
    resolvePath: (...paths) => {
      const combined = join(...paths);
      return isAbsolute(combined) ? combined : join(root, combined);
    },
    manifest: slug => manifests.load(slug),
    manifestConfig: slug => manifests.load(slug).config,
    idPatterns: () => {
      if (!idPatterns) {
        const slugs = listInitiativeSlugs(sourceRoot);
        const prefixes: string[] = [];
        for (const slug of slugs) {
          const prefix = manifests.load(slug).config?.prefix;
          if (prefix) prefixes.push(prefix);
        }
        const roleStarts = ["decision", "question", "evidence"].flatMap(t => config.types[t]?.id.start ?? []);
        const citable = Object.entries(config.types)
          .filter(([name]) => name !== "report")
          .map(([, b]) => b.id);
        idPatterns = deriveIdPatterns(prefixes, slugs, roleStarts, citable);
      }
      return idPatterns;
    },
    slot: <T>(key: symbol, init: () => T): T => {
      if (!slots.has(key)) slots.set(key, init());
      return slots.get(key) as T;
    },
    invalidateManifests: () => manifests.clear(),
    invalidate: () => {
      manifests.clear();
      slots.clear();
    },
  };
}
