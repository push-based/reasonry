/**
 * Initiative manifest recovery (RFC-KI-0009, Option C) — rebuild an initiative.json
 * for a manifest-less or corrupt initiative. Dry-run by default; never clobbers a
 * valid manifest.
 */

import { writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { walkMarkdown } from "../../kernel/fs/walk.js";
import {
  initiativeDir,
  listSourceFolders,
  readCharterAdrPrefix,
  INITIATIVE_CONFIG_FILE,
} from "../../kernel/config/layout.js";
import type { InitiativeConfigState } from "../../kernel/config/manifest.js";
import type { Engine } from "../../kernel/engine.js";
import { invalidateCache } from "./store.js";
import { invalidateIndex } from "../search/search.js";
import { allTypeFolders } from "../../kernel/config/types.js";

export interface RecoverInitiativeOptions {
  slug: string;
  /** The initiative's ID prefix, when neither the charter nor the old manifest holds one. */
  prefix?: string;
  /** The work the initiative governs, when the old manifest doesn't hold it. */
  domain?: string;
  execute?: boolean;
}

export interface RecoverInitiativeResult {
  slug: string;
  path: string;
  content: string;
  /** Prior manifest state — always "absent" or "invalid" (never "valid"). */
  priorState: InitiativeConfigState;
  prefix: string;
  /** Where the prefix came from. */
  prefixSource: "argument" | "manifest" | "charter";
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
 * default — never an auto-applied write. The prefix comes from the `prefix` argument,
 * else the corrupt manifest's `prefix` or `adr_prefix`, else the charter's legacy
 * `adr_prefix`; without any of them recovery refuses.
 */
async function recoverInitiativeManifestCore(
  engine: Engine,
  opts: RecoverInitiativeOptions,
): Promise<RecoverInitiativeResult> {
  const { slug, execute = false } = opts;

  // A folder without a manifest is not an initiative yet, and recovering one is the point.
  const knownSlugs = listSourceFolders(engine.sourceRoot);
  if (!knownSlugs.includes(slug)) {
    throw new Error(`Unknown initiative "${slug}". Known: ${knownSlugs.join(", ") || "(none)"}`);
  }

  const load = engine.manifest(slug);
  if (load.state === "valid") {
    throw new Error(
      `initiative.json for "${slug}" is already valid — recovery never overwrites a valid manifest. Edit it directly if it needs changes.`,
    );
  }

  const manifestPath = join(initiativeDir(engine.sourceRoot, slug), INITIATIVE_CONFIG_FILE);
  const prior = readPriorManifest(manifestPath);
  const priorPrefix =
    typeof prior?.prefix === "string"
      ? prior.prefix
      : typeof prior?.adr_prefix === "string"
        ? infix(prior.adr_prefix)
        : "";
  const charterPrefix = infix(readCharterAdrPrefix(engine.sourceRoot, slug) ?? "");
  const [prefix, prefixSource] = opts.prefix
    ? [opts.prefix, "argument" as const]
    : priorPrefix
      ? [priorPrefix, "manifest" as const]
      : [charterPrefix, "charter" as const];
  if (!prefix) {
    throw new Error(
      `No ID prefix for "${slug}": neither its manifest nor its charter holds one. Pass prefix, such as "VT" for ADR-VT-0001.`,
    );
  }

  const domain = opts.domain || (typeof prior?.domain === "string" ? prior.domain : "");
  if (!domain) {
    throw new Error(
      `No domain for "${slug}": its manifest doesn't hold one. Pass domain, one phrase on which work needs this knowledge base.`,
    );
  }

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
  if (typeof prior?.name === "string" && prior.name) manifest.name = prior.name;
  manifest.prefix = prefix;
  manifest.domain = domain;
  manifest.tags = inferredTags;
  manifest.recommends = [];

  // A manifest that parsed as JSON but failed the schema may still carry a hooks path
  // (RFC-KI-0038). Recovery cannot infer one from documents, so it is carried over
  // rather than silently dropped; malformed JSON has nothing to carry.
  if (typeof prior?.hooks === "string" && prior.hooks) manifest.hooks = prior.hooks;
  const content = JSON.stringify(manifest, null, 2) + "\n";

  if (execute) {
    await writeFile(manifestPath, content, "utf-8");
  }

  return {
    slug,
    path: engine.relativePath(manifestPath),
    content,
    priorState: load.state,
    prefix,
    prefixSource,
    inferredTags,
    documentsScanned: docs.length,
    executed: execute,
  };
}

/** The object of a manifest whose JSON still parses, else null. */
function readPriorManifest(manifestPath: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(manifestPath, "utf-8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    /* absent or malformed: nothing to carry */
  }
  return null;
}

/** The initiative's part of a legacy adr_prefix: "VT" from "ADR-VT". */
function infix(adrPrefix: string): string {
  return adrPrefix.replace(/^ADR-?/, "");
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
