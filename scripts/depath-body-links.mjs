#!/usr/bin/env node
// ── depath-body-links.mjs ────────────────────────────────────────────────────
//
// Collapses relative-path markdown links whose link TEXT is a bare document ID
// into a bare ID mention:
//
//   [ADR-PROJ-0034](../decisions/accepted/ADR-PROJ-0034-example.md)
//   -> ADR-PROJ-0034
//
// WHY: a relative path hardcodes the target's status folder. Every status
// transition moves the file and breaks every inbound link; slug drift breaks
// it too. `find_references` already resolves bare inline ID mentions via a
// per-initiative-prefix regex, so the machine layer never needed the path.
//
// This script touches document BODIES only. It never reads or writes
// frontmatter fields, and it never re-serializes the frontmatter block. To avoid a
// parse-and-reserialize round-trip, the frontmatter is preserved
// byte-for-byte by slicing it off the front of the original file content and
// re-concatenating it untouched, rather than round-tripping it through a YAML
// parser/serializer.
//
// Usage:
//   node scripts/depath-body-links.mjs <corpus-root> [--execute]
//   node scripts/depath-body-links.mjs --self-test
//
// Dry-run by default (matches house convention for mutation tools). Pass
// --execute to write changes.
//
// Report: printed to stdout, and written to <corpus-root>/../../depath-report.json

import { readFile, writeFile, readdir } from "node:fs/promises";
import { join, relative, resolve, dirname, basename, sep } from "node:path";
import matter from "gray-matter";

// ── Constants ────────────────────────────────────────────────────────────────

// Bare document ID: ADR-/RFC-/EVID- optionally with an initiative-namespace
// infix (ADR-PROJ-, RFC-PROJ-, EVID-PROJ-, ...), then digits.
// Matches both namespaced (ADR-PROJ-0034) and plain (RFC-0004) forms.
const ID_PATTERN = /^(?:ADR|RFC|EVID)-(?:[A-Z][A-Z0-9]*-)?\d{3,5}$/;

// Markdown inline link: [text](target). Text/target may not contain newlines
// or nested brackets/parens — deliberately conservative; markdown links in
// this corpus are single-line with no nested structure (verified: zero
// #anchor links exist, so no anchor-carrying link needs multi-token target
// parsing beyond the simple "first token is the path" handling below).
const LINK_RE = /\[([^[\]\n]*)\]\(([^()\n]*)\)/g;

const LINKS_HEADING_RE = /^##\s+Links\s*$/gim;

const SKIP_REASONS = {
  NON_BARE_ID_TEXT: "link text is not a bare document ID (prose link) — human decides",
  NON_MD_TARGET: "target is not a local .md file",
  EXTERNAL_LINK: "target is an external http(s)/other-protocol link",
  HAS_ANCHOR: "target carries a #anchor — fail-safe, not stripped",
  OUTSIDE_CORPUS_ROOT: "resolved target falls outside the corpus root (source/initiatives)",
  ID_FILENAME_MISMATCH:
    "linked ID does not match the target filename — possible pre-existing data defect, human decides",
};

// ── Body masking (protect fenced code blocks + inline code spans) ──────────

function maskLine(line) {
  return line.replace(/./g, " ");
}

function maskInlineCode(line) {
  return line.replace(/(`+)([^`\n]*?)\1/g, m => m.replace(/./g, " "));
}

/**
 * Replace fenced code blocks and inline code spans with same-length filler so
 * offsets/newlines line up exactly with the original body. The link-detection
 * regex runs against this masked text; matched index ranges are then read
 * back out of the ORIGINAL body, so real link syntax that happens to live
 * inside code is never touched — it simply never appears as a match.
 */
function maskBody(body) {
  const lines = body.split("\n");
  const out = [];
  let inFence = false;
  let fenceChar = null;
  let fenceLen = 0;
  for (const line of lines) {
    const fenceMatch = line.match(/^(\s{0,3})(`{3,}|~{3,})/);
    if (!inFence && fenceMatch) {
      inFence = true;
      fenceChar = fenceMatch[2][0];
      fenceLen = fenceMatch[2].length;
      out.push(maskLine(line));
      continue;
    }
    if (inFence) {
      const closeRe = new RegExp(`^\\s{0,3}(\\${fenceChar}{${fenceLen},})\\s*$`);
      out.push(maskLine(line));
      if (closeRe.test(line)) inFence = false;
      continue;
    }
    out.push(maskInlineCode(line));
  }
  return out.join("\n");
}

// ── Per-link classification ─────────────────────────────────────────────────

/**
 * Decide what to do with one matched link. Returns either
 * { action: "transform", replacement } or { action: "skip", reason }.
 *
 * corpusRoot and fileAbsPath are used only to resolve relative targets and
 * check they stay inside the corpus root — no filesystem access here.
 */
function classifyLink(text, target, { corpusRoot, fileAbsPath }) {
  if (target.includes("#")) {
    return { action: "skip", reason: SKIP_REASONS.HAS_ANCHOR };
  }
  if (/^([a-z][a-z0-9+.-]*):/i.test(target)) {
    // scheme:// or scheme: prefix (http, https, mailto, etc.)
    return { action: "skip", reason: SKIP_REASONS.EXTERNAL_LINK };
  }
  // Strip an optional trailing "title" token: `path "title"` — none observed
  // in the corpus, but handled defensively rather than assumed absent.
  const path = target.trim().split(/\s+/)[0] ?? "";
  if (!/\.md$/i.test(path)) {
    return { action: "skip", reason: SKIP_REASONS.NON_MD_TARGET };
  }
  if (!ID_PATTERN.test(text)) {
    return { action: "skip", reason: SKIP_REASONS.NON_BARE_ID_TEXT };
  }

  const resolvedTarget = resolve(dirname(fileAbsPath), path);
  const rootWithSep = corpusRoot.endsWith(sep) ? corpusRoot : corpusRoot + sep;
  if (!resolvedTarget.startsWith(rootWithSep) && resolvedTarget !== corpusRoot) {
    return { action: "skip", reason: SKIP_REASONS.OUTSIDE_CORPUS_ROOT };
  }

  const targetFilename = basename(resolvedTarget);
  if (!targetFilename.startsWith(text)) {
    return { action: "skip", reason: SKIP_REASONS.ID_FILENAME_MISMATCH };
  }

  return { action: "transform", replacement: text };
}

/**
 * Run the transform over one document body. Returns the new body plus a
 * per-file record of what was transformed/skipped, and whether a "## Links"
 * section is present.
 */
function transformBody(body, { corpusRoot, fileAbsPath }) {
  const masked = maskBody(body);
  const matches = [];
  LINK_RE.lastIndex = 0;
  let m;
  while ((m = LINK_RE.exec(masked))) {
    matches.push({ index: m.index, length: m[0].length, text: m[1], target: m[2], full: m[0] });
  }

  const transformed = [];
  const skipped = [];
  let out = "";
  let cursor = 0;

  for (const match of matches) {
    const decision = classifyLink(match.text, match.target, { corpusRoot, fileAbsPath });
    if (decision.action === "skip") {
      skipped.push({ original: match.full, reason: decision.reason });
      continue; // leave untouched — copied through by the final flush below
    }
    out += body.slice(cursor, match.index);
    out += decision.replacement;
    cursor = match.index + match.length;
    transformed.push({ original: match.full, replacement: decision.replacement });
  }
  out += body.slice(cursor);

  const linksHeadingMatches = [...body.matchAll(LINKS_HEADING_RE)];

  return {
    newBody: out,
    transformed,
    skipped,
    linksSection: { present: linksHeadingMatches.length > 0, count: linksHeadingMatches.length },
  };
}

/**
 * Split a file's raw content into a byte-for-byte frontmatter prefix and a
 * body, transform the body, and reassemble by plain string concatenation.
 *
 * Never re-serializes frontmatter: `matter().content` is always a literal
 * suffix of the original source (gray-matter slices, it does not rewrite),
 * so `content.length` is enough to recover the exact frontmatter prefix —
 * including its original quoting, key order, and comments — with zero
 * parsing round-trip.
 */
function processFileContent(raw, ctx) {
  const parsed = matter(raw);
  const body = parsed.content;
  const frontmatterPrefix = raw.slice(0, raw.length - body.length);
  const result = transformBody(body, ctx);
  return {
    newContent: frontmatterPrefix + result.newBody,
    transformed: result.transformed,
    skipped: result.skipped,
    linksSection: result.linksSection,
    changed: result.transformed.length > 0,
  };
}

// ── Filesystem walk ──────────────────────────────────────────────────────────

async function walkMarkdown(root) {
  const files = [];
  async function recurse(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await recurse(full);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        files.push(full);
      }
    }
  }
  await recurse(root);
  return files;
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function run(corpusRootArg, { execute }) {
  const corpusRoot = resolve(corpusRootArg);
  const files = await walkMarkdown(corpusRoot);
  files.sort();

  const report = {
    corpusRoot,
    mode: execute ? "execute" : "dry-run",
    generatedAt: new Date().toISOString(),
    totals: {
      filesScanned: files.length,
      filesTransformed: 0,
      linksTransformed: 0,
      linksSkipped: 0,
      filesWithLinksSection: 0,
    },
    files: [],
  };

  for (const fileAbsPath of files) {
    const raw = await readFile(fileAbsPath, "utf8");
    const result = processFileContent(raw, { corpusRoot, fileAbsPath });
    const relPath = relative(corpusRoot, fileAbsPath);

    if (result.linksSection.present) report.totals.filesWithLinksSection++;
    report.totals.linksTransformed += result.transformed.length;
    report.totals.linksSkipped += result.skipped.length;
    if (result.changed) report.totals.filesTransformed++;

    if (result.transformed.length > 0 || result.skipped.length > 0 || result.linksSection.present) {
      report.files.push({
        path: relPath,
        transformedCount: result.transformed.length,
        transformed: result.transformed,
        skipped: result.skipped,
        linksSection: result.linksSection,
      });
    }

    if (execute && result.changed) {
      await writeFile(fileAbsPath, result.newContent, "utf8");
    }
  }

  const reportPath = resolve(corpusRoot, "..", "..", "depath-report.json");
  await writeFile(reportPath, JSON.stringify(report, null, 2), "utf8");

  console.log(JSON.stringify(report, null, 2));
  console.log(`\nReport written to ${reportPath}`);
  console.log(
    `\n${execute ? "EXECUTED" : "DRY RUN"}: ${report.totals.filesScanned} files scanned, ` +
      `${report.totals.filesTransformed} files ${execute ? "changed" : "would change"}, ` +
      `${report.totals.linksTransformed} links ${execute ? "collapsed" : "would collapse"}, ` +
      `${report.totals.linksSkipped} links skipped, ` +
      `${report.totals.filesWithLinksSection} docs carry a "## Links" section.`,
  );
  if (!execute) {
    console.log(`\nRe-run with --execute to write changes.`);
  }

  return report;
}

// ── Self-test ────────────────────────────────────────────────────────────────

function runSelfTest() {
  const corpusRoot = resolve("/fake/source/initiatives");
  const fileAbsPath = resolve("/fake/source/initiatives/my-initiative/decisions/accepted/ADR-PROJ-0099-example.md");
  const ctx = { corpusRoot, fileAbsPath };

  const cases = [
    {
      name: "plain ID link",
      input: "See [ADR-PROJ-0034](../decisions/accepted/ADR-PROJ-0034-example.md) for details.",
      expected: "See ADR-PROJ-0034 for details.",
    },
    {
      name: "prose-text link",
      input: "See [the prerequisite decision](../decisions/accepted/ADR-PROJ-0034-example.md) for details.",
      expected: "See [the prerequisite decision](../decisions/accepted/ADR-PROJ-0034-example.md) for details.",
    },
    {
      name: "code-fenced link",
      input: "Example:\n```md\n[ADR-PROJ-0034](../decisions/accepted/ADR-PROJ-0034-example.md)\n```\nDone.",
      expected: "Example:\n```md\n[ADR-PROJ-0034](../decisions/accepted/ADR-PROJ-0034-example.md)\n```\nDone.",
    },
    {
      name: "inline-code link",
      input: "Inline: `[ADR-PROJ-0034](../decisions/accepted/ADR-PROJ-0034-example.md)` end.",
      expected: "Inline: `[ADR-PROJ-0034](../decisions/accepted/ADR-PROJ-0034-example.md)` end.",
    },
    {
      name: "link with an anchor",
      input: "See [ADR-PROJ-0034](../decisions/accepted/ADR-PROJ-0034-example.md#scope) end.",
      expected: "See [ADR-PROJ-0034](../decisions/accepted/ADR-PROJ-0034-example.md#scope) end.",
    },
    {
      name: "external link",
      input: "See [ADR-PROJ-0034](https://example.com/ADR-PROJ-0034.md) end.",
      expected: "See [ADR-PROJ-0034](https://example.com/ADR-PROJ-0034.md) end.",
    },
    {
      name: "already-bare ID",
      input: "Already bare: ADR-PROJ-0034 mentioned in prose.",
      expected: "Already bare: ADR-PROJ-0034 mentioned in prose.",
    },
  ];

  let pass = 0;
  let fail = 0;
  console.log("── depath-body-links self-test ──\n");
  for (const c of cases) {
    const result = transformBody(c.input, ctx);
    const ok = result.newBody === c.expected;
    if (ok) pass++;
    else fail++;
    console.log(`[${ok ? "PASS" : "FAIL"}] ${c.name}`);
    console.log(`  input:    ${JSON.stringify(c.input)}`);
    console.log(`  expected: ${JSON.stringify(c.expected)}`);
    console.log(`  actual:   ${JSON.stringify(result.newBody)}`);
    if (result.transformed.length) console.log(`  transformed: ${JSON.stringify(result.transformed)}`);
    if (result.skipped.length) console.log(`  skipped: ${JSON.stringify(result.skipped)}`);
    console.log("");
  }

  // Idempotency check: running the transform again on each expected output
  // must produce zero further changes.
  console.log("── idempotency check ──\n");
  let idemPass = 0;
  let idemFail = 0;
  for (const c of cases) {
    const first = transformBody(c.input, ctx);
    const second = transformBody(first.newBody, ctx);
    const ok = second.newBody === first.newBody && second.transformed.length === 0;
    if (ok) idemPass++;
    else idemFail++;
    console.log(`[${ok ? "PASS" : "FAIL"}] ${c.name} — second pass produces no further change`);
  }

  console.log(`\nSelf-test: ${pass}/${cases.length} transform cases passed, ${fail} failed.`);
  console.log(`Idempotency: ${idemPass}/${cases.length} passed, ${idemFail} failed.`);

  return fail === 0 && idemFail === 0;
}

// ── CLI entry ────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--self-test")) {
    const ok = runSelfTest();
    process.exit(ok ? 0 : 1);
  }

  const execute = args.includes("--execute");
  const positional = args.filter(a => !a.startsWith("--"));
  const corpusRootArg = positional[0];

  if (!corpusRootArg) {
    console.error("Usage: node scripts/depath-body-links.mjs <corpus-root> [--execute]");
    console.error("       node scripts/depath-body-links.mjs --self-test");
    process.exit(1);
  }

  await run(corpusRootArg, { execute });
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
