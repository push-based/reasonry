#!/usr/bin/env node
// ── verify-quotes.mjs ────────────────────────────────────────────────────────
//
// Checks that every deciding line a triage quotes exists verbatim in its source.
//
// WHY: triagers paraphrase, and a status-changing row rests on one quoted line.
// Before this script existed, every triage run wrote its own checker.
//
// Input: a JSON file holding an array of { "row", "source", "quote" }.
//   - `source` is a document ID, resolved to the one file under source/ whose
//     name starts with that ID, or a path relative to the workspace root
//     (a changelog, a wiki page, a raw intake).
//   - Matching is exact except for whitespace and blockquote markers, so a quote
//     that wraps across lines still matches. Markdown emphasis is NOT stripped:
//     the quote must be verbatim.
//
// Usage:
//   node verify-quotes.mjs <checks.json> [--root <workspace-root>]
//   node verify-quotes.mjs --self-test
//
// Exits 1 when any quote is missing or any source doesn't resolve to one file.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, relative } from "node:path";
import assert from "node:assert/strict";

const ID = /^[A-Z]+(?:-[A-Z]+)*-\d{4}$/;

// Drop blockquote markers at line starts, then collapse whitespace.
export const norm = (text) =>
  text.replace(/^[ \t]*(?:>[ \t]?)+/gm, "").replace(/\s+/g, " ").trim();

// Returns the 1-based line where the quote starts, or null when it isn't there.
export function locate(raw, quote) {
  const q = norm(quote);
  let text = "";
  const starts = []; // [offset in text, line number]
  raw.split("\n").forEach((line, i) => {
    const n = norm(line);
    if (!n) return;
    if (text) text += " ";
    starts.push([text.length, i + 1]);
    text += n;
  });
  const at = q ? text.indexOf(q) : -1;
  if (at < 0) return null;
  let line = 1;
  for (const [offset, n] of starts) {
    if (offset > at) break;
    line = n;
  }
  return line;
}

function resolveSource(root, source) {
  if (ID.test(source)) {
    const hits = readdirSync(join(root, "source"), { recursive: true }).filter((p) => {
      const name = basename(p);
      return name === `${source}.md` || (name.startsWith(`${source}-`) && name.endsWith(".md"));
    });
    return hits.length === 1
      ? { path: join(root, "source", hits[0]) }
      : { error: `${hits.length} files under source/ match ${source}` };
  }
  const path = join(root, source);
  return existsSync(path) ? { path } : { error: `no file at ${source}` };
}

function main(argv) {
  const rootFlag = argv.indexOf("--root");
  const root = rootFlag >= 0 ? argv[rootFlag + 1] : process.cwd();
  const file = argv.find((a, i) => !a.startsWith("--") && (rootFlag < 0 || i !== rootFlag + 1));
  if (!file) {
    console.error("usage: node verify-quotes.mjs <checks.json> [--root <workspace-root>]");
    return 2;
  }
  const checks = JSON.parse(readFileSync(file, "utf8"));
  let failed = 0;
  for (const { row, source, quote } of checks) {
    const { path, error } = resolveSource(root, source);
    if (error) {
      failed++;
      console.log(`ERROR ${row}  ${error}`);
      continue;
    }
    const line = locate(readFileSync(path, "utf8"), quote);
    const where = relative(root, path);
    if (line) console.log(`PASS  ${row}  ${where}:${line}`);
    else {
      failed++;
      console.log(`FAIL  ${row}  not in ${where}: "${quote.slice(0, 80)}"`);
    }
  }
  console.log(`\n${checks.length - failed}/${checks.length} quotes verified`);
  return failed ? 1 : 0;
}

function selfTest() {
  assert.equal(norm("a\n   b\t c"), "a b c");
  assert.equal(norm("> quoted\n> line"), "quoted line");
  const doc = "# Title\n\nThe gate applies\nto every label.\n\n> Status note: kept\n> for history.\n";
  assert.equal(locate(doc, "The gate applies to every label."), 3);
  assert.equal(locate(doc, "Status note: kept for history."), 6);
  assert.equal(locate(doc, "to every label"), 4);
  assert.equal(locate(doc, "**The gate applies**"), null);
  assert.equal(locate(doc, "   "), null);
  assert.ok(ID.test("ADR-SSR-0023") && ID.test("RFC-ORG-0005") && !ID.test("plan/roadmap.md"));
  console.log("self-test passed");
  return 0;
}

process.exitCode = process.argv.includes("--self-test") ? selfTest() : main(process.argv.slice(2));
