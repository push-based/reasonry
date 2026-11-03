/**
 * Initiative-manifest validation (RFC-KI-0009, Option A) — the fourth read-only
 * core. Pure detection: it reads and reports, never mutates.
 */

import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { distance } from "fastest-levenshtein";
import { initiativeDir, readCharterAdrPrefix, INITIATIVE_CONFIG_FILE } from "../../kernel/config/layout.js";
import { INITIATIVE_CONFIG_KNOWN_KEYS } from "../../kernel/config/schema.js";
import { getInitiativeSlugs } from "../../kernel/fs/walk.js";
import type { Engine } from "../../kernel/engine.js";
import type { HookRegistry } from "../hooks/contract.js";

export interface InitiativeValidationIssue {
  slug: string;
  file: string;
  errors: string[];
  warnings: string[];
}

export interface InitiativeValidationResult {
  totalInitiatives: number;
  totalErrors: number;
  totalWarnings: number;
  issues: InitiativeValidationIssue[];
}

/** Nearest authored key within edit-distance 2, else null (slug is loader-injected). */
function nearestKnownKey(key: string): string | null {
  const candidates = (INITIATIVE_CONFIG_KNOWN_KEYS as readonly string[]).filter(k => k !== "slug");
  let best: string | null = null;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = distance(key, c);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best !== null && bestDist <= 2 ? best : null;
}

export interface ValidateInitiativeOptions {
  /**
   * Instance hook registry (RFC-KI-0038). A manifest whose declared hook module is
   * missing, fails to import, or has the wrong shape is reported here, on the manifest
   * file, as errors; advisory loader findings are warnings.
   */
  hooks?: HookRegistry;
}

/**
 * Validate each initiative's initiative.json manifest. Mirrors the source/wiki cores.
 *
 * - Errors: malformed JSON, non-object manifest, and schema type violations — the
 *   states the loader today swallows into a silent empty-vocab degrade.
 * - Warnings: unknown / likely-typo top-level keys (which `.passthrough()` accepts
 *   silently).
 * A directory is only treated as an initiative when it declares itself one — a manifest
 * file (even a corrupt one) or a charter adr_prefix (OQ5, "either"); a stray directory
 * under the source root is skipped, not warned about. An absent manifest that a charter
 * still serves is a legitimate degrade and is reported clean.
 */
export async function validateInitiativeCore(
  engine: Engine,
  opts?: ValidateInitiativeOptions,
): Promise<InitiativeValidationResult> {
  const hooks = opts?.hooks ?? engine.hooks;
  const sourceRoot = engine.sourceRoot;
  const slugs = getInitiativeSlugs(engine).filter(
    slug =>
      existsSync(join(initiativeDir(sourceRoot, slug), INITIATIVE_CONFIG_FILE)) ||
      readCharterAdrPrefix(sourceRoot, slug) !== null,
  );
  const issues: InitiativeValidationIssue[] = [];
  let totalErrors = 0;
  let totalWarnings = 0;

  for (const slug of slugs) {
    const manifestPath = join(initiativeDir(sourceRoot, slug), INITIATIVE_CONFIG_FILE);
    const relPath = engine.relativePath(manifestPath);
    const errors: string[] = [];
    const warnings: string[] = [];

    let rawManifest: string | null = null;
    try {
      rawManifest = await readFile(manifestPath, "utf-8");
    } catch {
      rawManifest = null;
    }

    if (rawManifest === null) {
      // Absent → legitimate degrade, but only if the charter can supply a prefix.
      if (!readCharterAdrPrefix(sourceRoot, slug)) {
        warnings.push(
          'No initiative.json and no charter adr_prefix — IDs will mint as bare "ADR-…" and the tag gate stays unconstrained',
        );
      }
    } else {
      // Authoritative valid/invalid + JSON/type diagnostics come from the loader,
      // so the loader and validate agree on what "healthy" means.
      const load = engine.manifest(slug);
      if (load.state === "invalid") {
        for (const d of load.diagnostics) errors.push(d);
      }
      // Typo detection: a misspelled key parses valid under .passthrough() and never
      // reaches the loader's error path, so diff authored keys here regardless of state.
      let authored: unknown;
      try {
        authored = JSON.parse(rawManifest);
      } catch {
        authored = null;
      }
      if (authored && typeof authored === "object" && !Array.isArray(authored)) {
        const known = new Set(INITIATIVE_CONFIG_KNOWN_KEYS as readonly string[]);
        const knownList = [...known].filter(k => k !== "slug").join(", ");
        for (const key of Object.keys(authored)) {
          if (!known.has(key)) {
            const near = nearestKnownKey(key);
            warnings.push(`Unknown key "${key}"${near ? ` — did you mean "${near}"?` : ""} (known: ${knownList})`);
          }
        }
      }
    }

    const hookEntry = hooks.get(slug);
    if (hookEntry) {
      if (hookEntry.state === "broken") errors.push(...hookEntry.diagnostics);
      warnings.push(...hookEntry.warnings);
    }

    if (errors.length || warnings.length) {
      issues.push({ slug, file: relPath, errors, warnings });
      totalErrors += errors.length;
      totalWarnings += warnings.length;
    }
  }

  return { totalInitiatives: slugs.length, totalErrors, totalWarnings, issues };
}
