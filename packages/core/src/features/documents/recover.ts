/**
 * Initiative manifest recovery (RFC-KI-0009, Option C) — rebuild an initiative.json
 * for a manifest-less or corrupt initiative. Dry-run by default; never clobbers a
 * valid manifest.
 */

import { writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getInitiativeSlugs, walkMarkdown } from "../../kernel/fs/walk.js";
import { initiativeDir, readCharterAdrPrefix, INITIATIVE_CONFIG_FILE } from "../../kernel/config/layout.js";
import type { InitiativeConfigState } from "../../kernel/config/manifest.js";
import type { Engine } from "../../kernel/engine.js";
import { invalidateCache } from "./store.js";
import { invalidateIndex } from "../search/search.js";
import { allTypeFolders } from "../../kernel/config/types.js";

export interface RecoverInitiativeOptions {
  slug: string;
  execute?: boolean;
}

export interface RecoverInitiativeResult {
  slug: string;
  path: string;
  content: string;
  /** Prior manifest state — always "absent" or "invalid" (never "valid"). */
  priorState: InitiativeConfigState;
  adrPrefix: string | null;
  /** Tag vocabulary inferred from tags observed across the initiative's documents. */
  inferredTags: string[];
  /** Number of documents scanned to infer the vocabulary. */
  documentsScanned: number;
  executed: boolean;
}

/**
 * Reconstruct an initiative.json for a manifest-less or corrupt initiative.
 * Non-clobbering — it refuses to touch a *valid* manifest. It recovers what the
 * runtime charter-fallback never does: the tag vocabulary, inferred from tags
 * actually observed across the initiative's docs.
 *
 * The inferred vocabulary is a heuristic (observed tags may include historical or
 * erroneous ones), so this is a *proposal* for a human to review under the dry-run
 * default — never an auto-applied write. adr_prefix comes from the charter, the
 * loader's own fallback source.
 */
async function recoverInitiativeManifestCore(
  engine: Engine,
  opts: RecoverInitiativeOptions,
): Promise<RecoverInitiativeResult> {
  const { slug, execute = false } = opts;

  const knownSlugs = getInitiativeSlugs(engine);
  if (!knownSlugs.includes(slug)) {
    throw new Error(`Unknown initiative "${slug}". Known: ${knownSlugs.join(", ") || "(none)"}`);
  }

  const load = engine.manifest(slug);
  if (load.state === "valid") {
    throw new Error(
      `initiative.json for "${slug}" is already valid — recovery never overwrites a valid manifest. Edit it directly if it needs changes.`,
    );
  }

  // adr_prefix from the charter (the loader's existing fallback source).
  const adrPrefix = readCharterAdrPrefix(engine.sourceRoot, slug);

  // Infer the vocabulary from tags observed across the initiative's own documents.
  const scanDirs = allTypeFolders(engine.config).map(sub => join(initiativeDir(engine.sourceRoot, slug), sub));
  const docs = await walkMarkdown(scanDirs);
  const observed = new Set<string>();
  for (const d of docs) {
    const t = d.frontmatter.tags;
    if (Array.isArray(t)) {
      for (const tag of t) if (typeof tag === "string") observed.add(tag);
    }
  }
  const inferredTags = [...observed].sort();

  // Build the manifest (slug is loader-injected from the directory name, not written).
  const manifest: Record<string, unknown> = {};
  if (adrPrefix) manifest.adr_prefix = adrPrefix;
  manifest.tags = inferredTags;
  manifest.recommends = [];

  const manifestPath = join(initiativeDir(engine.sourceRoot, slug), INITIATIVE_CONFIG_FILE);
  // A manifest that parsed as JSON but failed the schema may still carry a hooks path
  // (RFC-KI-0038). Recovery cannot infer one from documents, so it is carried over
  // rather than silently dropped; malformed JSON has nothing to carry.
  const priorHooks = readPriorHooks(manifestPath);
  if (priorHooks) manifest.hooks = priorHooks;
  const content = JSON.stringify(manifest, null, 2) + "\n";

  if (execute) {
    await writeFile(manifestPath, content, "utf-8");
  }

  return {
    slug,
    path: engine.relativePath(manifestPath),
    content,
    priorState: load.state,
    adrPrefix,
    inferredTags,
    documentsScanned: docs.length,
    executed: execute,
  };
}

/** The `hooks` string of a manifest whose JSON still parses, else null. */
function readPriorHooks(manifestPath: string): string | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(manifestPath, "utf-8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const hooks = (parsed as Record<string, unknown>).hooks;
      if (typeof hooks === "string" && hooks.length > 0) return hooks;
    }
  } catch {
    /* absent or malformed: nothing to carry */
  }
  return null;
}

export async function recoverInitiativeManifest(
  engine: Engine,
  opts: RecoverInitiativeOptions,
): Promise<RecoverInitiativeResult> {
  const result = await recoverInitiativeManifestCore(engine, opts);
  if (result.executed) {
    engine.invalidateManifests(); // the manifest just changed on disk
    invalidateCache(engine);
    invalidateIndex(engine);
  }
  return result;
}
