// ── Single source of truth for all schema constants ─────────────────────────
import type { ReportType, ResolutionAction, ReportSeverity } from "../types.js";

// The ID grammar helpers live in ./id-patterns.ts (pure); re-exported here for callers.
export { expectedIdPrefix, escapeForRegex } from "./id-patterns.js";

// Tag vocabularies are per-initiative data, declared in each initiative's manifest
// (source/initiatives/<slug>/initiative.json → `tags`) and read through
// engine.manifestConfig(). There is no global tag enum — validation checks a doc's
// tags against the owning initiative's vocabulary only.

export const REQUIRED_FIELDS = ["doc_type", "id", "title", "status", "initiative", "date"] as const;
export const TAGS_REQUIRED_TYPES = ["adr", "rfc", "evidence"] as const;

/** Static ID patterns for the un-prefixed forms. The prefix-derived patterns
 *  (any ADR/RFC/EVID id the workspace admits, wiki source ids) live on the engine:
 *  `engine.idPatterns()`. */
export const ID_PATTERNS: { rfc: RegExp; evidence: RegExp } = {
  rfc: /^RFC-\d{4}$/,
  evidence: /^EVID-\d{4}$/,
};

/** Regex for files to skip during scanning */
export const SKIP_FILES =
  /^(_template-|AUDIT-|TAGGING-SYSTEM|README|frontmatter-values|people-and-teams|decisions-extracted|decisions-backlog)/;

// ── Report-specific constants ───────────────────────────────────────────────

export const REPORT_TYPES: readonly ReportType[] = ["drift", "contradiction", "missing-evidence"] as const;

/**
 * `open` → `resolved` | `rejected`.
 *
 * `acknowledged` used to sit between them, meaning "a human confirmed this is real but
 * has not fixed it". It carried no field of its own — `severity` is optional and
 * settable on an open report — and the transition table already documented
 * `open → resolved` and `open → rejected` as shortcuts, so the middle state was
 * skippable by design. A status that changes nothing and can always be skipped is a
 * second name for `open`.
 */

export const RESOLUTION_ACTIONS: readonly ResolutionAction[] = [
  "source-updated",
  "wiki-refreshed",
  "evidence-added",
  "no-action-needed",
] as const;

export const REPORT_SEVERITIES: readonly ReportSeverity[] = ["low", "medium", "high"] as const;

/** ID pattern for report documents */
export const REPORT_ID_PATTERN = /^RPT-(\d{4})$/;

// ── Wiki-specific constants ─────────────────────────────────────────────────

/** The files OKF v0.2 reserves in a bundle: neither is a concept page. */
export const WIKI_SKIP_FILES = /^(index|log)\.md$/;

/** The Open Knowledge Format version the wiki bundle follows (decision 54). */
export const OKF_VERSION = "0.2";
export const WIKI_REQUIRED_FIELDS = ["type", "title", "summary", "initiative", "sources", "generated"] as const;
