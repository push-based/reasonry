/**
 * Deterministic body-template conformance checks.
 *
 * Sibling of self-consistency.ts, and the same contract: mechanically decidable only,
 * WARNINGS only, run on every `validate --target source`. Where self-consistency
 * compares a document to ITSELF, this compares it to the body template its doc_type
 * declares — the section set, the section names, and the size ceilings.
 *
 * What is deliberately NOT here: the register half of the writing standard. "No
 * aphorism", "no drafting history", "cite rather than re-argue", and em-dash density
 * are not mechanically decidable, and the one that is (em-dash density) was measured
 * against a real corpus and fired on 70% of documents — a check that flags the middle
 * of the distribution reports nothing. Those stay review-time rules in the body guides,
 * and the semantic read stays with the document-self-consistency-reader sub-agent.
 *
 * The contract per doc_type lives in config (`templates` in docs-mcp.config.json,
 * defaults in config.schema.ts), so a deployment can retune ceilings and declare its
 * own conventional sections without forking the engine.
 */

import { visit } from "unist-util-visit";
import { parseMarkdown, textOf, startLine } from "./markdown.js";
import type { TemplateContract } from "../../kernel/config/schema.js";
import type { Frontmatter } from "../../kernel/types.js";

/** Fenced code blocks — stripped before any heading, question, or link scan. */
const FENCE_LINE = /^\s*(?:```|~~~)/;

/** Inline code spans; a heading or "?" inside one is an example, not prose. */
const INLINE_CODE = /`[^`\n]*`/g;

/** Markdown inline links — the target may carry a "?" query string. */
const INLINE_LINK_TARGET = /\[([^\]]*)\]\([^)]*\)/g;

/** Quoted spans — a named question is not an asked one. Straight and curly pairs. */
const QUOTED_SPAN = /"[^"\n]*"|“[^”\n]*”|'[^'\n]{2,}'|‘[^’\n]*’/g;

/** A markdown table row — cells carry labels, not the section's own open questions. */
const TABLE_ROW = /^\s*\|.*\|\s*$/;

/** Emphasised spans — *…* / _…_ commonly carry a stated test or criterion. */
const EMPHASISED_SPAN = /\*\*?[^*\n]+\*?\*|_[^_\n]+_/g;

/**
 * Abbreviations whose period is not a sentence end. Without these, "e.g." and "i.e."
 * inflate every summary's sentence count by one and the cap fires on documents that
 * are within it.
 */
const ABBREVIATIONS = /\b(?:e\.g|i\.e|etc|vs|cf|approx|no|fig|ch|sec)\./gi;

/** Reduce a heading to comparable text: no emphasis, no backticks, single spaces. */
function normalizeHeading(raw: string): string {
  return raw
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface Heading {
  /** Heading text as authored (normalized for whitespace/emphasis only). */
  text: string;
  /** 1-based line number within the body. */
  line: number;
}

/**
 * Collect every H2 in the body from an mdast parse. A parser sees the heading shapes the
 * old regex reader missed: a setext H2 (text over `---`), an ATX heading closed with
 * trailing hashes (their hashes are not its text), and a `##` line that only looks like a
 * heading because a `~~~` line falsely closed a ```` ``` ```` block above it.
 */
export function extractH2(body: string): Heading[] {
  const out: Heading[] = [];
  visit(parseMarkdown(body), "heading", node => {
    if (node.depth !== 2) return;
    out.push({ text: textOf(node).replace(/\s+/g, " ").trim(), line: startLine(node) });
  });
  return out;
}

/**
 * Resolve an authored heading to its canonical name.
 * Matching is case-insensitive throughout: "Non-goals" and "Non-Goals" are the same
 * section, and spending a warning on the capital G would be noise.
 */
export function canonicalize(text: string, contract: TemplateContract): string {
  const lower = text.toLowerCase();
  for (const [authored, canonical] of Object.entries(contract.aliases)) {
    if (authored.toLowerCase() === lower) return canonical;
  }
  return text;
}

/** Count sentences in a summary, discounting abbreviation periods. */
export function countSentences(text: string): number {
  const cleaned = text.replace(ABBREVIATIONS, "");
  const n = (cleaned.match(/[.!?]["')\]]?(?=\s|$)/g) ?? []).length;
  return n || 1;
}

/**
 * Strip everything that can hold a "?" without asking anything: code, link
 * targets, quoted spans, and emphasised spans. What survives is prose.
 *
 * Quoted and emphasised spans are stripped because a stating section routinely
 * names a question rather than asking one — a decision that applies the test
 * *can a coding agent enforce this?*, or that labels two page types "how do I…"
 * versus "what constrains this?", has settled the matter, not deferred it.
 * Counting those hits reports the sections that did the most to define their
 * terms, which is the opposite of the defect this check exists to find.
 */
function proseOnly(line: string): string {
  return line
    .replace(INLINE_CODE, "")
    .replace(INLINE_LINK_TARGET, "$1")
    .replace(QUOTED_SPAN, "")
    .replace(EMPHASISED_SPAN, "");
}

/**
 * Warn when a section that must state something instead asks something.
 * Reported once per section with an occurrence count, not once per line — a Decision
 * section written as a series of questions is one defect, not six.
 */
function checkNoQuestions(body: string, contract: TemplateContract): string[] {
  if (!contract.noQuestionsIn.length) return [];
  const targets = new Set(contract.noQuestionsIn.map(s => s.toLowerCase()));
  const warnings: string[] = [];

  let inFence = false;
  let section: string | null = null;
  let count = 0;
  let firstLine = 0;

  const flush = () => {
    if (section && count) {
      warnings.push(
        `## ${section} poses ${count} question${count === 1 ? "" : "s"} (first at body line ${firstLine}) — ` +
          `a ${section.toLowerCase()} section states; move the question to Open Questions`,
      );
    }
    count = 0;
    firstLine = 0;
  };

  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (FENCE_LINE.test(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const h = lines[i].match(/^##\s+(.+)$/);
    if (h) {
      flush();
      const canonical = canonicalize(normalizeHeading(h[1]), contract);
      section = targets.has(canonical.toLowerCase()) ? canonical : null;
      continue;
    }
    if (!section) continue;
    // A table row is not prose. Its cells hold labels — the "what it looks for"
    // column of a checklist, or an open-question disposition table recording what
    // this decision closed. Counting those reports the sections that documented
    // their resolutions most carefully, which inverts the check.
    if (TABLE_ROW.test(lines[i])) continue;
    // Count question marks, not lines that hold one — three questions in a row are
    // three questions, and the message says so.
    const hits = (proseOnly(lines[i]).match(/\?/g) ?? []).length;
    if (hits) {
      if (!count) firstLine = i + 1;
      count += hits;
    }
  }
  flush();
  return warnings;
}

/**
 * Check one document against its doc_type's template contract.
 *
 * `totalLines` is the whole file including frontmatter, matching what `wc -l` reports,
 * so a ceiling breach is legible against the number an author can check by hand.
 */
export function checkTemplateConformance(
  fm: Frontmatter,
  body: string,
  totalLines: number,
  contracts: Record<string, TemplateContract> | undefined,
): string[] {
  const docType = typeof fm.doc_type === "string" ? fm.doc_type : "";
  const contract = contracts?.[docType];
  if (!contract) return [];

  const warnings: string[] = [];

  // ── Sections ──────────────────────────────────────────────────────────────
  const headings = extractH2(body);
  const present = new Set<string>();
  const known = new Set([...contract.required, ...contract.optional].map(s => s.toLowerCase()));

  const unknown: Heading[] = [];
  for (const h of headings) {
    const canonical = canonicalize(h.text, contract);
    if (known.has(canonical.toLowerCase())) {
      present.add(canonical.toLowerCase());
    } else if (contract.flagUnknown) {
      unknown.push(h);
    }
  }

  const missing = contract.required.filter(r => !present.has(r.toLowerCase()));
  if (missing.length) {
    warnings.push(
      `Template: missing required section${missing.length === 1 ? "" : "s"} ` +
        missing.map(s => `"## ${s}"`).join(", "),
    );
  }

  for (const h of unknown) {
    warnings.push(
      `Template: "## ${h.text}" (body line ${h.line}) is not a ${docType} section — ` +
        `fold it into the section it qualifies, or declare it in config types.${docType}.template.optional`,
    );
  }

  // ── Size ──────────────────────────────────────────────────────────────────
  if (contract.maxLines && totalLines > contract.maxLines) {
    warnings.push(
      `Template: ${totalLines} lines exceeds the ${contract.maxLines}-line ceiling for ${docType} — ` +
        `split it, or move the argument to an RFC, the measurement to an EVID, the drafting history to the changelog`,
    );
  }

  const summary = typeof fm.summary === "string" ? fm.summary.trim() : "";
  if (summary) {
    const words = summary.split(/\s+/).filter(Boolean).length;
    if (contract.summaryMaxWords && words > contract.summaryMaxWords) {
      warnings.push(
        `Template: summary is ${words} words, over the ${contract.summaryMaxWords}-word cap — ` +
          `state what was decided and what it replaces, not why`,
      );
    }
    const sentences = countSentences(summary);
    if (contract.summaryMaxSentences && sentences > contract.summaryMaxSentences) {
      warnings.push(
        `Template: summary is ${sentences} sentences, over the ${contract.summaryMaxSentences}-sentence cap`,
      );
    }
  }

  // ── Register (the mechanically decidable sliver) ──────────────────────────
  warnings.push(...checkNoQuestions(body, contract));

  return warnings;
}
