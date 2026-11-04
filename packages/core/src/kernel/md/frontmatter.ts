// ── YAML frontmatter parsing utilities ──────────────────────────────────────
import matter from "gray-matter";
import type { Frontmatter } from "../types.js";

/**
 * Normalize a value parsed by gray-matter / js-yaml:
 * - Date objects → "YYYY-MM-DD" strings
 * - Date objects one level down in a map → full ISO 8601 date-time strings
 * - Other values pass through unchanged
 */
function normalizeValue(val: unknown): unknown {
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  // A nested map holds date-times, not dates: a wiki page's `generated.at` (OKF v0.2)
  // keeps its time, normalized to UTC.
  if (val && typeof val === "object" && !Array.isArray(val) && Object.getPrototypeOf(val) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(val as Record<string, unknown>).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v]),
    );
  }
  return val;
}

/**
 * Normalize a single entry inside a link array.
 *
 * Scalars are coerced to strings (a bare `2026-01-01` parses as a Date, an
 * unquoted numeric-looking ID as a number). Anything non-scalar — a nested map,
 * a nested array, null — is deliberately **passed through unchanged** so the Zod
 * layer rejects it with a shape error. Blanket `String(...)` used to turn a map
 * into the literal `"[object Object]"`, which then surfaced much later as a
 * baffling "references unknown ID: [object Object]" xref failure.
 */
function normalizeLinkEntry(val: unknown): unknown {
  const norm = normalizeValue(val);
  if (typeof norm === "string") return norm;
  if (typeof norm === "number" || typeof norm === "boolean") return String(norm);
  return norm;
}

/**
 * Normalize all values in a gray-matter data object to match
 * the expected Frontmatter shape produced by the legacy parser.
 */
function normalizeFrontmatter(data: Record<string, unknown>): Frontmatter {
  const fm: Frontmatter = {};

  for (const [key, raw] of Object.entries(data)) {
    const val = normalizeValue(raw);

    if (key === "links" && Array.isArray(val)) {
      // `links: [ADR-X, EVID-Y]` — the only accepted shape. This case is NOT
      // redundant with the generic Array.isArray branch below: that one applies
      // normalizeValue (Date → string only), while link entries additionally
      // coerce number/boolean scalars to strings, so an unquoted numeric-looking
      // ID still parses. Non-scalars stay as-is so LinksSchema rejects them.
      // A map-shaped `links:` falls through to the generic else and is stored
      // unchanged, which LinksSchema then rejects — the intended outcome.
      fm.links = val.map(normalizeLinkEntry) as string[];
    } else if (key === "provenance" && typeof val === "object" && val !== null && !Array.isArray(val)) {
      // Normalize provenance: convert Date values to strings
      const prov: Record<string, unknown> = {};
      for (const [pk, pv] of Object.entries(val as Record<string, unknown>)) {
        prov[pk] = normalizeValue(pv);
      }
      (fm as Record<string, unknown>).provenance = prov;
    } else if (Array.isArray(val)) {
      (fm as Record<string, unknown>)[key] = val.map(v => normalizeValue(v));
    } else {
      (fm as Record<string, unknown>)[key] = val;
    }
  }

  return fm;
}

/**
 * Parse YAML frontmatter from markdown content.
 * Returns null if no frontmatter block found.
 *
 * Uses gray-matter for robust YAML parsing with normalization
 * to ensure dates stay as strings and link values are arrays.
 */
export function parseFrontmatter(content: string): Frontmatter | null {
  // Quick check: content must start with ---
  if (!content.startsWith("---")) return null;

  try {
    const result = matter(content);
    // gray-matter returns empty object if no frontmatter
    if (!result.data || Object.keys(result.data).length === 0) return null;
    return normalizeFrontmatter(result.data);
  } catch {
    return null;
  }
}

/**
 * Extract the body (content after frontmatter) from a markdown string.
 * Uses gray-matter for reliable splitting.
 */
export function extractBody(content: string): string {
  try {
    const result = matter(content);
    return result.content;
  } catch {
    return content;
  }
}
