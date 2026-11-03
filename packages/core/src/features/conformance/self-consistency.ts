/**
 * Deterministic intra-document checks (RFC-KI-0022, Option D).
 *
 * Every other validation surface compares a document to something EXTERNAL — the Zod
 * schema to a type contract, `validate --target xrefs` to other documents' existence.
 * These compare a document to ITSELF, and only over the subset that is mechanically
 * decidable: arithmetic, and string identity between frontmatter and body.
 *
 * Scope is deliberately narrow. The semantic half of intra-document consistency — a
 * later section silently redefining a set an earlier one fixed, a load-bearing term
 * carrying two senses, a summary claiming a property the body's detail contradicts —
 * is not reachable from here and belongs to the `document-self-consistency-reader`
 * sub-agent. This is the cheap first line that runs on every `validate`, not a
 * replacement for that read.
 *
 * Everything here is reported as a WARNING, never an error. Each check is a heuristic
 * over prose, and a false error would block a legitimate document; a false warning
 * costs one glance. `strict: true` is the caller's opt-in to treat them as blocking.
 *
 * The table, list and code shapes come from an mdast parse (see ./markdown.ts), so a
 * fenced or indented example, a GFM table without outer pipes, and a loose list are all
 * read the way a CommonMark/GFM reader would.
 */

import { visit } from "unist-util-visit";
import type { Frontmatter } from "../../kernel/types.js";
import {
  parseMarkdown,
  textOf,
  plainInline,
  numericCell,
  tableCells,
  totalRowIndex,
  startLine,
  type NumericCell,
} from "./markdown.js";

/** Doc references as they appear in prose: ADR-KI-0014, EVID-0007, RFC-PROJ-0022. */
const DOC_REF = /\b(?:ADR|RFC|EVID)-(?:[A-Z][A-Z0-9]*-)?\d{3,4}\b/g;

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

/** Body rows of a parsed table, excluding one Total/Sum row; -1 when none remain. */
function countableTableRows(rows: string[][]): number {
  const ti = totalRowIndex(rows);
  const body = ti >= 0 ? rows.filter((_, i) => i !== ti) : rows;
  return body.length > 0 ? body.length : -1;
}

/**
 * Check 1 — a table with a `Total` row whose columns do not add up.
 *
 * This is the check with the clearest first-party motivation in the corpus: a census
 * whose three buckets summed to 448 against its own stated 452-line total shipped
 * because nobody added the column up (EVID-AIC-0065 § Method, error 3).
 *
 * Percentage columns carry a tolerance of 0.5 per summed row, because each displayed
 * value may itself be rounded — 57% + 26% + 17% is a correct rendering of a total that
 * is exactly 100, and flagging it would be a false positive by construction.
 */
export function checkTableTotals(body: string): string[] {
  const warnings: string[] = [];

  visit(parseMarkdown(body), "table", table => {
    const rows = tableCells(table);
    const header = rows[0] ?? [];
    const bodyRows = rows.slice(1);

    const ti = totalRowIndex(bodyRows);
    if (ti < 0) return;

    const totalRow = bodyRows[ti];
    const otherRows = bodyRows.filter((_, i) => i !== ti);
    if (otherRows.length < 2) return;

    const columnCount = Math.max(totalRow.length, ...otherRows.map(r => r.length));

    for (let col = 1; col < columnCount; col++) {
      const declared = numericCell(totalRow[col] ?? "");
      if (!declared) continue;

      const parsed = otherRows.map(r => numericCell(r[col] ?? ""));
      if (parsed.some(p => p === null)) continue;

      const cells = parsed as NumericCell[];
      const sum = cells.reduce((s, c) => s + c.value, 0);
      const allPercent = declared.isPercent && cells.every(c => c.isPercent);
      const tolerance = allPercent ? cells.length * 0.5 : 0;

      if (Math.abs(sum - declared.value) > tolerance) {
        const label = (header[col] ?? "") || `column ${col + 1}`;
        warnings.push(
          `Table at line ${startLine(table)}: column "${label}" totals ${declared.value} ` +
            `but its ${cells.length} rows sum to ${sum}`,
        );
      }
    }
  });

  return warnings;
}

/**
 * Check 2 — "Three outcomes:" followed by four bullets.
 *
 * Deliberately narrow. The count must be the last thing on a paragraph that ENDS in a
 * colon, and the very next block must be a list or a table. A count stated mid-paragraph,
 * or separated from its list by prose, is not reachable this way and is left to the reader
 * sub-agent — a miss costs nothing here, a false positive costs trust in every warning.
 */
export function checkStatedCounts(body: string): string[] {
  const warnings: string[] = [];

  visit(parseMarkdown(body), "paragraph", (para, index, parent) => {
    if (index === null || index === undefined || !parent) return;

    const paraText = textOf(para);
    if (!paraText.trimEnd().endsWith(":")) return;

    const text = paraText.replace(/\s*:\s*$/, "");
    const match = [
      ...text.matchAll(
        /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+([A-Za-z][\w-]*(?:\s+[A-Za-z][\w-]*)?)$/gi,
      ),
    ].pop();
    if (!match) return;

    // "enriches two of them:" counts a subset of something stated elsewhere — the list
    // below is the whole set, not the two. Partitives are the dominant false positive for
    // this check, and they are identifiable by the "of" that follows the number.
    if (/^of\b/i.test(match[2])) return;

    const stated = NUMBER_WORDS[match[1].toLowerCase()] ?? Number(match[1]);
    if (!Number.isFinite(stated) || stated < 2 || stated > 20) return;

    const next = parent.children[index + 1];
    if (!next) return;

    let actual = -1;
    let kind = "list";
    if (next.type === "list") {
      actual = next.children.length;
    } else if (next.type === "table") {
      actual = countableTableRows(tableCells(next).slice(1));
      kind = "table";
    } else {
      return;
    }

    if (actual < 0 || actual === stated) return;

    warnings.push(
      `Line ${para.position?.end.line ?? 0}: states "${match[1]} ${match[2]}" but the ${kind} ` +
        `below it has ${actual} item${actual === 1 ? "" : "s"}`,
    );
  });

  return warnings;
}

/**
 * Check 3 — frontmatter that does not describe the body, over the mechanical half only.
 *
 * (a) The `# H1` must carry the frontmatter `title`. The house convention is
 *     `# <ID>: <title>`, so containment rather than equality is the test.
 * (b) A document id cited in `summary` should appear somewhere in the body. A summary
 *     that leans on a decision the body never mentions is a summary describing a draft
 *     that no longer exists.
 *
 * The semantic half — does `summary` describe what the body actually DECIDED — is not
 * mechanically decidable and stays with the reader sub-agent.
 */
export function checkFrontmatterBodyAgreement(fm: Frontmatter, body: string): string[] {
  const warnings: string[] = [];

  const title = typeof fm.title === "string" ? fm.title.trim() : "";
  if (title) {
    const h1 = body.split("\n").find(l => /^#\s+\S/.test(l));
    if (h1) {
      // Compare on words alone. A title written "tome: a plugin" and an H1 written
      // "tome — a plugin" are the same title, and flagging the dash would spend the
      // check's whole credibility on punctuation. Dropped or altered WORDS still fire.
      const normalize = (s: string) =>
        plainInline(s)
          .toLowerCase()
          .replace(/[^a-z0-9\s]+/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      if (!normalize(h1.replace(/^#\s+/, "")).includes(normalize(title))) {
        warnings.push(`H1 heading does not carry the frontmatter title ("${title}")`);
      }
    }
  }

  const summary = typeof fm.summary === "string" ? fm.summary : "";
  if (summary) {
    const own = typeof fm.id === "string" ? fm.id : "";
    const cited = [...new Set(summary.match(DOC_REF) ?? [])].filter(id => id !== own);
    const missing = cited.filter(id => !body.includes(id));
    if (missing.length) {
      warnings.push(`summary cites ${missing.join(", ")}, which the body never mentions`);
    }
  }

  return warnings;
}

/** Run every deterministic intra-document check over one parsed document. */
export function checkIntraDocument(fm: Frontmatter, body: string): string[] {
  return [...checkTableTotals(body), ...checkStatedCounts(body), ...checkFrontmatterBodyAgreement(fm, body)];
}
