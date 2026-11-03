#!/usr/bin/env node
/**
 * verify-artifact — referential integrity check for authored agent artifacts.
 *
 * Every relative link, reference path, and template path an artifact names must resolve to a file
 * that exists. This is the deterministic half of the Verify phase: it makes no judgment about
 * content, only about whether the things an artifact points at are actually there.
 *
 * It exists because an authored artifact once shipped with a dangling pointer to a mandatory
 * verification gate — the gate resolved to nothing, and nothing noticed. An agent checking its own
 * links by reading them is the failure mode; this is a check that cannot report success on a
 * broken path.
 *
 *   node verify-artifact.mjs <path> [--quiet]
 *
 *   <path>    A file or directory. Directories are walked recursively for markdown.
 *   --quiet   Suppress per-reference "ok" lines; print only failures and the summary.
 *
 * Exit: 0 = every reference resolved · 1 = at least one broken · 2 = usage error.
 *
 * Zero dependencies, so it runs anywhere Node does — including as a standing lint over a whole
 * skills tree, not just a freshly authored artifact.
 */

import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join, dirname, resolve, relative } from "node:path";

// Extensions that make a backticked string look like a real local file rather than prose.
const FILE_EXTENSIONS = /\.(md|mjs|cjs|js|ts|tsx|json|ya?ml|sh|py|txt|toml)$/i;

// A reference carrying any of these is a placeholder or a glob, not a concrete path.
// `...` is an ellipsis in prose ("./references/..."), never a real path segment.
const PLACEHOLDER = /[<>{}*$|]|\.\.\./;

const SCHEME = /^(https?:|mailto:|tel:|ftp:|data:)/i;

/** Recursively collect markdown files under a directory. */
function collectMarkdown(target) {
  const stat = statSync(target);
  if (stat.isFile()) return target.endsWith(".md") ? [target] : [];

  const out = [];
  for (const entry of readdirSync(target, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = join(target, entry.name);
    if (entry.isDirectory()) out.push(...collectMarkdown(full));
    else if (entry.name.endsWith(".md")) out.push(full);
  }
  return out.sort();
}

/**
 * Decide whether a candidate string is a local path this check should resolve.
 *
 * `strict` applies to backticked inline code, where the signal is much weaker than a markdown
 * link. There it additionally demands an explicitly-relative prefix (`./` or `../`) and a known
 * file extension. That prefix is what separates a pointer *this file makes* from prose that merely
 * mentions a path — `wiki/index.md` or `docs/foo.md` in a sentence is a workspace-root reference or
 * an illustration, and resolving it against the file's own directory would be meaningless.
 */
function isCheckable(target, { strict }) {
  if (!target) return false;
  if (SCHEME.test(target)) return false;
  if (target.startsWith("#")) return false;          // pure anchor — same document
  if (target.startsWith("/") || target.startsWith("~")) return false; // absolute — environment-specific
  if (PLACEHOLDER.test(target)) return false;        // <slug>, {name}, globs, ellipses
  if (strict && !/^\.\.?\//.test(target)) return false;
  if (strict && !FILE_EXTENSIONS.test(target.split("#")[0])) return false;
  return true;
}

/** Strip the anchor and percent-decode, leaving a filesystem-resolvable path. */
function toPath(target) {
  const withoutAnchor = target.split("#")[0].trim();
  try {
    return decodeURIComponent(withoutAnchor);
  } catch {
    return withoutAnchor;
  }
}

/**
 * Extract every checkable reference from one markdown file.
 *
 * Fenced code blocks are skipped entirely — a link inside a fence is an illustration of what an
 * artifact should look like, not a pointer this artifact makes. This mirrors how the engine's own
 * xref validator treats bodies.
 */
function extractReferences(file) {
  const lines = readFileSync(file, "utf-8").split(/\r?\n/);
  const refs = [];
  let inFence = false;

  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;

    // Inline code first: `./references/foo.md` — a path the artifact names without linking it.
    const INLINE = /`([^`\n]+)`/g;
    for (const m of line.matchAll(INLINE)) {
      const target = m[1].trim();
      if (isCheckable(target, { strict: true })) {
        refs.push({ line: i + 1, target, kind: "path" });
      }
    }

    // Then blank the inline-code spans and look for links in what remains. Order matters in both
    // directions: inline code may *contain* a link that is an illustration rather than a pointer
    // (`[text](./x.md)` shown as an example), and a real link's label is frequently itself a
    // backticked path — [`docs/x.md`](../../docs/x.md) — where the label is display text, not a
    // second reference. Blanking with spaces preserves column positions.
    const residue = line.replace(INLINE, (m) => " ".repeat(m.length));

    // Markdown links: [text](target) — the definitive signal.
    for (const m of residue.matchAll(/\[[^\]]*\]\(([^)\s]+)\)?/g)) {
      const target = m[1];
      if (isCheckable(target, { strict: false })) {
        refs.push({ line: i + 1, target, kind: "link" });
      }
    }
  });

  return refs;
}

function main() {
  const args = process.argv.slice(2);
  const quiet = args.includes("--quiet");
  const target = args.find((a) => !a.startsWith("--"));

  if (!target) {
    console.error("usage: verify-artifact.mjs <file-or-directory> [--quiet]");
    process.exit(2);
  }
  if (!existsSync(target)) {
    console.error(`verify-artifact: no such path: ${target}`);
    process.exit(2);
  }

  const files = collectMarkdown(target);
  if (files.length === 0) {
    console.error(`verify-artifact: no markdown files found under ${target}`);
    process.exit(2);
  }

  const results = [];
  for (const file of files) {
    for (const ref of extractReferences(file)) {
      const resolved = resolve(dirname(file), toPath(ref.target));
      results.push({ ...ref, file, ok: existsSync(resolved) });
    }
  }

  const broken = results.filter((r) => !r.ok);
  const base = statSync(target).isDirectory() ? target : dirname(target);
  const label = (f) => relative(base, f) || f;

  console.log(`verify-artifact — ${target}`);
  console.log(`  scanned ${files.length} file${files.length === 1 ? "" : "s"}, ${results.length} reference${results.length === 1 ? "" : "s"}`);
  console.log("");

  for (const r of broken) {
    console.log(`  BROKEN  ${label(r.file)}:${r.line} -> ${r.target}`);
  }
  if (!quiet) {
    for (const r of results.filter((x) => x.ok)) {
      console.log(`  ok      ${label(r.file)}:${r.line} -> ${r.target}`);
    }
  }

  console.log("");
  if (broken.length === 0) {
    console.log(`${results.length} reference${results.length === 1 ? "" : "s"} resolved — PASS`);
    process.exit(0);
  }
  console.log(`${broken.length} broken reference${broken.length === 1 ? "" : "s"} — FAIL`);
  process.exit(1);
}

main();
