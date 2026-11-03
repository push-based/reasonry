/**
 * Per-initiative manifest loading (source/initiatives/<slug>/initiative.json), cached
 * per slug and revalidated by file stamp on every hit, so an edited, created, or
 * deleted manifest (or, on the degrade paths, charter) is picked up on the next load
 * with no relaunch. One cache per engine; it owns no process-global state.
 */

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { InitiativeConfigSchema, type InitiativeConfig } from "./schema.js";
import { INITIATIVE_CONFIG_FILE, charterFile, readCharterAdrPrefix } from "./layout.js";

/**
 * How a manifest load resolved:
 * - `valid`   — initiative.json exists and parsed against the schema.
 * - `absent`  — no initiative.json; the value is charter-derived (or null). This is
 *               a legitimate, by-design degrade for a not-yet-filled-in initiative.
 * - `invalid` — initiative.json exists but is malformed JSON or violates the schema.
 *               The value still degrades to the charter fallback (so callers keep
 *               working), but `diagnostics` records the failure so it is no longer
 *               silent: a corrupt manifest must not quietly disable the tag gate.
 */
export type InitiativeConfigState = "valid" | "absent" | "invalid";

export interface InitiativeConfigLoad {
  slug: string;
  config: InitiativeConfig | null;
  state: InitiativeConfigState;
  /** Parse / schema failure messages. Non-empty only when state === "invalid". */
  diagnostics: string[];
}

/**
 * Cache entry: the load plus the freshness stamps of the files it was derived from.
 * `manifestStamp` is initiative.json; `charterStamp` is context/charter.md and is
 * tracked only on the degrade paths (absent/invalid), where the value may be
 * charter-derived. `null` means "file absent" — a plain string compare therefore
 * also detects a file appearing or disappearing.
 */
interface Entry {
  load: InitiativeConfigLoad;
  manifestStamp: string | null;
  charterStamp: string | null;
}

/**
 * Freshness stamp for a file: mtime + size (size catches a same-length-tick rewrite
 * class that mtime alone can miss on coarse-mtime filesystems). Null when absent.
 * statSync is single-digit microseconds — cheap enough to run on every cache hit,
 * where a debounce would reintroduce exactly the staleness window this closes.
 */
function fileStamp(path: string): string | null {
  try {
    const s = statSync(path);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return null;
  }
}

export class ManifestCache {
  private readonly cache = new Map<string, Entry>();

  /**
   * @param onInvalidate Called whenever a cached load is dropped, by a detected
   *   on-disk change or by `clear()`, so state derived from manifest data (the
   *   engine's ID patterns) never outlives the data it came from.
   */
  constructor(
    private readonly sourceRoot: string,
    private readonly onInvalidate: () => void = () => {},
  ) {}

  private charterFallback(slug: string): InitiativeConfig | null {
    const prefix = readCharterAdrPrefix(this.sourceRoot, slug);
    return prefix ? InitiativeConfigSchema.parse({ slug, adr_prefix: prefix }) : null;
  }

  /**
   * Load an initiative's manifest, distinguishing *absent* from *present-but-invalid*
   * (RFC-KI-0009 Option B). `slug` is injected from the directory name. The returned
   * `config` degrades to a charter-derived adr_prefix with an empty tag vocabulary on
   * both degrade paths; `state` and `diagnostics` say why.
   */
  load(slug: string): InitiativeConfigLoad {
    const manifestPath = join(this.sourceRoot, slug, INITIATIVE_CONFIG_FILE);
    const charterPath = charterFile(this.sourceRoot, slug);

    const cached = this.cache.get(slug);
    if (cached) {
      const manifestNow = fileStamp(manifestPath);
      // A valid load never read the charter, so its stamp is not part of freshness.
      const charterNow = cached.load.state === "valid" ? cached.charterStamp : fileStamp(charterPath);
      if (manifestNow === cached.manifestStamp && charterNow === cached.charterStamp) {
        return cached.load;
      }
      // Stale: drop the entry and everything derived from manifest data, then fall
      // through to a fresh load. Deliberately does NOT invalidate the document store
      // or search index — a manifest edit changes the vocabulary and prefix, not
      // document content (recover resets those because it also rewrites what
      // recovery reports).
      this.cache.delete(slug);
      this.onInvalidate();
    }

    const manifestStamp = fileStamp(manifestPath);
    let raw: string | null = null;
    try {
      raw = readFileSync(manifestPath, "utf-8");
    } catch {
      raw = null; // file absent or unreadable → the legitimate degrade path
    }

    const cacheEntry = (load: InitiativeConfigLoad): InitiativeConfigLoad => {
      this.cache.set(slug, {
        load,
        manifestStamp,
        // Only the degrade paths derive from the charter; a valid load ignores it.
        charterStamp: load.state === "valid" ? null : fileStamp(charterPath),
      });
      return load;
    };

    let result: InitiativeConfigLoad;
    if (raw === null) {
      result = { slug, config: this.charterFallback(slug), state: "absent", diagnostics: [] };
    } else {
      const diagnostics: string[] = [];
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        diagnostics.push(`invalid JSON: ${(err as Error).message}`);
      }

      if (!diagnostics.length) {
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          diagnostics.push("manifest must be a JSON object");
        } else {
          const res = InitiativeConfigSchema.safeParse({ slug, ...parsed });
          if (res.success) {
            return cacheEntry({ slug, config: res.data, state: "valid", diagnostics: [] });
          }
          for (const issue of res.error.issues) {
            diagnostics.push(`${issue.path.join(".") || "(root)"}: ${issue.message}`);
          }
        }
      }

      // Present-but-invalid: degrade the value exactly as the absent path does, but
      // record the diagnostics so the corruption is no longer silent.
      result = { slug, config: this.charterFallback(slug), state: "invalid", diagnostics };
    }

    return cacheEntry(result);
  }

  /** Drop every cached load (after a manifest is rewritten at runtime, or in tests). */
  clear(): void {
    this.cache.clear();
    this.onInvalidate();
  }
}
