// ── Single source of truth for all schema constants ─────────────────────────
import type { DocType, ReportType, ReportStatus, ResolutionAction, ReportSeverity } from "../types.js";

// The ID grammar helpers live in ./id-patterns.ts (pure); re-exported here for callers.
export { adrPrefixInfix, expectedIdPrefix, escapeForRegex } from "./id-patterns.js";

export const DOC_TYPES: readonly DocType[] = [
  "adr",
  "rfc",
  "evidence",
  "charter",
  "context",
  "plan",
  "report",
] as const;

// Tag vocabularies are per-initiative data, declared in each initiative's manifest
// (source/initiatives/<slug>/initiative.json → `tags`) and read through
// engine.manifestConfig(). There is no global tag enum — validation checks a doc's
// tags against the owning initiative's vocabulary only.

export const REQUIRED_FIELDS = ["doc_type", "id", "title", "status", "initiative", "date"] as const;
export const TAGS_REQUIRED_TYPES = ["adr", "rfc", "evidence"] as const;

/**
 * Status → subfolder name for ADRs in decisions/.
 *
 * One folder per status, same name. `pending` used to exist as a second spelling of
 * `proposed`, both mapping to a folder called `pending/` — two names for one state, and
 * a folder whose name matched neither statuses nor the other spelling. A reader could
 * not tell whether the two differed. Only the folder is a placement decision; reads go
 * through frontmatter, so a deployment still holding a `decisions/pending/` directory
 * keeps working, and its documents move on their next transition.
 */
export const STATUS_FOLDERS: Record<string, string> = {
  draft: "draft",
  proposed: "proposed",
  accepted: "accepted",
  rejected: "rejected",
  superseded: "superseded",
  blocked: "blocked",
  archived: "archived",
};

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
export const REPORT_STATUSES: readonly ReportStatus[] = ["open", "resolved", "rejected"] as const;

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

export const WIKI_CATEGORIES = ["rule", "guide", "context", "initiative"] as const;
export const WIKI_INTENTS = ["enforce", "execute", "understand", "orient"] as const;
export const WIKI_OPERATIONS = ["generate", "ingest", "refresh", "lint"] as const;

export const WIKI_CATEGORY_TO_DIR: Record<string, string> = {
  rule: "rules",
  guide: "guides",
  context: "context",
};

export const WIKI_CATEGORY_TO_INTENT: Record<string, string> = {
  rule: "enforce",
  guide: "execute",
  context: "understand",
  initiative: "orient",
};

/** Agent-ref rule id (e.g. R-01, T-02) — a single rule inside a rules file. */
export const AGENT_REF_PATTERN = /^[A-Z]-\d{2,3}$/;

/**
 * Agent-ref artifact path — a workspace-relative path to a whole authored artifact, for the
 * artifact types that carry no per-rule ids (a skill, sub-agent, hook, or tool integration).
 * Deliberately not anchored to `output/ai/`: the agent root is per-initiative configuration
 * (`initiative.json` → `agent.root`), so anchoring here would break any initiative that moves it.
 * Rejects absolute paths and `..` traversal; requires a directory segment and a file extension,
 * which keeps a bare word like "bad" a warning rather than a silently accepted ref.
 */
export const AGENT_REF_PATH_PATTERN = /^(?!\/)(?!.*\.\.)[\w.-]+(?:\/[\w.-]+)+\.[A-Za-z0-9]+$/;

/**
 * A wiki page's `agent_refs` entry is valid as either a rule id or an artifact path. Both forms
 * are documented in `wiki/SCHEMA.md`; a page pointing at a skill or hook has no
 * rule id to cite, so the path form is the only way it can close the source→artifact back-link.
 */
export function isValidAgentRef(ref: string): boolean {
  return AGENT_REF_PATTERN.test(ref) || AGENT_REF_PATH_PATTERN.test(ref);
}

export const WIKI_SKIP_FILES = /^(SCHEMA|index|log|README)\./;
export const WIKI_REQUIRED_FIELDS = [
  "title",
  "summary",
  "category",
  "intent",
  "sources",
  "last_updated",
  "last_operation",
  "initiative",
] as const;
