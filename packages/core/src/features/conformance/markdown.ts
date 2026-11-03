/**
 * Markdown reading for the deterministic body checks, over a real CommonMark + GFM parse
 * tree (mdast) rather than the regex-and-one-bit-fence readers this module used to hold.
 *
 * The checks need four shapes — table, list, fenced/indented code, and the bare text of a
 * cell — and a parser gives all four by construction: a `~~~` line no longer closes a
 * ```` ``` ```` block, a 4-space indented example is code not content, a GFM table without
 * outer pipes is seen, an escaped or code-spanned pipe stays inside its cell, and a loose
 * list's continuation paragraph keeps the item count right. RFC-KI-0022's findings 1–14.
 */

import { fromMarkdown } from "mdast-util-from-markdown";
import { gfm } from "micromark-extension-gfm";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { frontmatter } from "micromark-extension-frontmatter";
import { frontmatterFromMarkdown } from "mdast-util-frontmatter";
import type { Nodes, Root, Table } from "mdast";

/**
 * Parse a document body into an mdast tree with GFM (tables, strikethrough, …) and YAML
 * frontmatter enabled. Frontmatter is recognised so that a leading `---` block, passed in
 * when a caller hands over a whole file rather than its body, becomes an ignored `yaml`
 * node instead of a thematic break that turns the block above it into a setext heading.
 */
export function parseMarkdown(body: string): Root {
  return fromMarkdown(body, {
    extensions: [gfm(), frontmatter(["yaml"])],
    mdastExtensions: [...gfmFromMarkdown(), frontmatterFromMarkdown(["yaml"])],
  });
}

/**
 * The bare text of a phrasing subtree: text and inline code verbatim, emphasis / strong /
 * strikethrough / links unwrapped to their content, an image reduced to its alt text. This
 * is the parser-backed replacement for the old character-class strip, so a literal `_`, `*`
 * or `~` that never delimited a span survives.
 */
export function textOf(node: Nodes): string {
  switch (node.type) {
    case "text":
    case "inlineCode":
      return node.value;
    case "image":
      return node.alt ?? "";
    case "break":
      return " ";
    default:
      return "children" in node ? (node.children as Nodes[]).map(textOf).join("") : "";
  }
}

/** Markup-stripped, trimmed text of a short inline string — a title, an H1, a heading. */
export function plainInline(text: string): string {
  return textOf(parseMarkdown(text)).trim();
}

export interface NumericCell {
  value: number;
  isPercent: boolean;
}

/**
 * Read a cell's text as a number, or null when it is anything else. A comma is accepted
 * only in thousands position; a stray comma ("1,2,3") or any other separator makes the
 * cell unreadable — and a column this cannot read in full is a column it must not add up.
 */
export function numericCell(text: string): NumericCell | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const isPercent = trimmed.endsWith("%");
  const bare = (isPercent ? trimmed.slice(0, -1) : trimmed).trim();
  const plain = /^-?\d+(?:\.\d+)?$/;
  const grouped = /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
  if (!plain.test(bare) && !grouped.test(bare)) return null;
  return { value: Number(bare.replace(/,/g, "")), isPercent };
}

/** Every row of a GFM table as trimmed cell text; row 0 is the header. */
export function tableCells(table: Table): string[][] {
  return table.children.map(row => row.children.map(cell => textOf(cell).trim()));
}

/**
 * Index of the first row whose whole first cell is a total label — "Total", "Totals",
 * "Sum" — else -1. The label must be the WHOLE cell: "Total lines analysed" is a
 * description, not a claim that the column beneath it adds up.
 */
export function totalRowIndex(rows: string[][]): number {
  return rows.findIndex(r => r.length > 0 && /^(?:totals?|sum)$/i.test(r[0]));
}

/** 1-based line where a node begins, or 0 when position info is absent. */
export function startLine(node: Nodes): number {
  return node.position?.start.line ?? 0;
}
