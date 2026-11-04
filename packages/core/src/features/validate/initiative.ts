/**
 * Initiative-manifest validation (RFC-KI-0009, Option A) — the fourth read-only
 * core. Pure detection: it reads and reports, never mutates.
 */

import { join } from "node:path";
import { distance } from "fastest-levenshtein";
import { initiativeDir, listSourceFolders, INITIATIVE_CONFIG_FILE } from "../../kernel/config/layout.js";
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
 * - Errors: malformed JSON, non-object manifest, schema violations, and unknown keys,
 *   with the nearest known key suggested for a likely typo.
 * - Warnings: a folder under the source root without initiative.json. The engine does not
 *   treat it as an initiative, so none of its documents is scanned.
 */
export async function validateInitiativeCore(
  engine: Engine,
  opts?: ValidateInitiativeOptions,
): Promise<InitiativeValidationResult> {
  const hooks = opts?.hooks ?? engine.hooks;
  const sourceRoot = engine.sourceRoot;
  const slugs = getInitiativeSlugs(engine);
  const issues: InitiativeValidationIssue[] = [];
  let totalErrors = 0;
  let totalWarnings = 0;

  for (const folder of listSourceFolders(sourceRoot)) {
    if (slugs.includes(folder)) continue;
    const file = engine.relativePath(join(initiativeDir(sourceRoot, folder), INITIATIVE_CONFIG_FILE));
    issues.push({
      slug: folder,
      file,
      errors: [],
      warnings: [`No initiative.json: the folder is not an initiative, and none of its documents is scanned`],
    });
    totalWarnings += 1;
  }

  for (const slug of slugs) {
    const manifestPath = join(initiativeDir(sourceRoot, slug), INITIATIVE_CONFIG_FILE);
    const relPath = engine.relativePath(manifestPath);
    const errors: string[] = [];
    const warnings: string[] = [];

    const load = engine.manifest(slug);
    if (load.state === "invalid") {
      const knownList = INITIATIVE_CONFIG_KNOWN_KEYS.filter(k => k !== "slug").join(", ");
      for (const d of load.diagnostics) {
        const unknown = d.match(/^Unknown key "(.+)"$/);
        if (!unknown) {
          errors.push(d);
          continue;
        }
        const near = nearestKnownKey(unknown[1]);
        errors.push(`${d}${near ? ` — did you mean "${near}"?` : ""} (known: ${knownList})`);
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
