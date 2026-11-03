/**
 * Validation orchestrator — runs the four independent cores and tallies them.
 */

import { validateSourceCore, type SourceValidationResult } from "./source.js";
import { validateWikiCore, type WikiValidationResult } from "./wiki.js";
import { validateXrefsCore, type XrefValidationResult } from "./xrefs.js";
import { validateInitiativeCore, type InitiativeValidationResult } from "./initiative.js";
import { join } from "node:path";
import { getInitiativeSlugs } from "../../kernel/fs/walk.js";
import { INITIATIVE_CONFIG_FILE, initiativeDir } from "../../kernel/config/layout.js";
import type { Engine } from "../../kernel/engine.js";
import type { HookRegistry } from "../hooks/contract.js";

export interface ValidationResult {
  target: string;
  source?: SourceValidationResult;
  wiki?: WikiValidationResult;
  xrefs?: XrefValidationResult;
  initiative?: InitiativeValidationResult;
  totalErrors: number;
  totalWarnings: number;
  valid: boolean;
}

export interface ValidateOptions {
  strict?: boolean;
  dirs?: string[];
  /** Instance hooks (RFC-KI-0038), loaded by the host; forwarded to the source and initiative cores. */
  hooks?: HookRegistry;
  committable?: (absPath: string) => boolean;
}

export async function validate(
  engine: Engine,
  target: "source" | "wiki" | "xrefs" | "initiative" | "all" = "all",
  opts?: ValidateOptions,
): Promise<ValidationResult> {
  const strict = opts?.strict ?? false;
  const hooks = opts?.hooks ?? engine.hooks;
  const committable = opts?.committable ?? engine.committable;
  // `dirs` scopes a directory scan, which only the source, wiki, and xrefs cores
  // perform. Against "all" it is ambiguous (one list cannot mean three trees at once),
  // and the initiative core self-selects its slugs and would silently ignore it —
  // reject both instead of no-opping.
  if ((target === "all" || target === "initiative") && opts?.dirs?.length) {
    throw new Error(
      `\`dirs\` cannot be combined with target "${target}" — it scopes a directory scan, which only the source, wiki, and xrefs targets perform.`,
    );
  }
  // Warm the manifest loads so stamp revalidation runs before any core does. The
  // xrefs core reads the lazily-cached ID patterns without ever touching the config
  // loader; without this, an xrefs-only sweep after an external manifest edit would
  // run on the pre-edit prefixes.
  for (const slug of getInitiativeSlugs(engine)) engine.manifest(slug);
  let totalErrors = 0;
  let totalWarnings = 0;
  const result: ValidationResult = { target, totalErrors: 0, totalWarnings: 0, valid: true };

  if (target === "source" || target === "all") {
    const r = await validateSourceCore(engine, { dirs: opts?.dirs, strict, hooks, committable });
    result.source = r;
    totalErrors += r.totalErrors;
    totalWarnings += r.totalWarnings;
  }

  if (target === "wiki" || target === "all") {
    // Resolve every cited source id and check index membership, matching the CLI
    // sweep in scripts/check.ts. Without these the wiki core only regex-checks the id
    // format, so a wiki page citing a source that does not exist validates clean
    // through the MCP tool while failing on the command line.
    const r = await validateWikiCore(engine, { dirs: opts?.dirs, strict, checkSources: true, checkIndex: true });
    result.wiki = r;
    totalErrors += r.totalErrors;
    totalWarnings += r.totalWarnings;
  }

  if (target === "xrefs" || target === "all") {
    const r = validateXrefsCore(engine, { dirs: opts?.dirs });
    result.xrefs = r;
    totalErrors += r.totalErrors;
    totalWarnings += r.totalWarnings;
  }

  if (target === "initiative" || target === "all") {
    const r = await validateInitiativeCore(engine, { hooks });
    result.initiative = r;
    totalErrors += r.totalErrors;
    totalWarnings += r.totalWarnings;
  } else {
    // A broken hook module is attributed to its manifest, which only the initiative
    // core reports. A source-only run must still fail on it, or a typo in the hooks
    // path would silently remove every domain check from that surface.
    const issues: InitiativeValidationResult["issues"] = [];
    for (const [slug, entry] of hooks) {
      if (entry.state !== "broken") continue;
      issues.push({
        slug,
        file: engine.relativePath(join(initiativeDir(engine.sourceRoot, slug), INITIATIVE_CONFIG_FILE)),
        errors: [...entry.diagnostics],
        warnings: [],
      });
    }
    if (issues.length) {
      const brokenErrors = issues.reduce((n, i) => n + i.errors.length, 0);
      result.initiative = { totalInitiatives: issues.length, totalErrors: brokenErrors, totalWarnings: 0, issues };
      totalErrors += brokenErrors;
    }
  }

  result.totalErrors = totalErrors;
  result.totalWarnings = totalWarnings;
  result.valid = totalErrors === 0 && (!strict || totalWarnings === 0);
  return result;
}
