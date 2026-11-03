#!/usr/bin/env node
/**
 * validate-edited-file.mjs — post-edit adapter for the workspace's write-time guard:
 * packages/cli/src/validate-file.ts (a path shim over `docs-mcp validate --files`), or
 * scripts/mcp/validate-file.ts in a workspace still on the single-package layout.
 *
 * Reads a post-edit hook payload on stdin, pulls the edited paths out of it, and runs
 * the write-time guard against THOSE paths. Harnesses name the path differently:
 * `tool_input.file_path` (Claude Code, Gemini CLI), `toolArgs` (GitHub Copilot), or the
 * `*** Update File:` lines of an apply_patch call (Codex).
 *
 * Why explicit paths and not the guard's no-args mode:
 *   The guard's no-args mode enumerates `git status --porcelain`. Any initiative
 *   listed in .git/info/exclude — which is how this template keeps local test
 *   corpora out of its history — never appears there. The hook would then run,
 *   exit 0, print nothing, and report clean forever on the exact corpus being
 *   edited. A guard that cannot fail is worse than no guard, so the paths come
 *   from the payload.
 *
 * Warn-only. Emits the findings as additional context so they land in the agent's
 * context without blocking the write. It never blocks and never throws: a guard
 * that wedges the session gets deleted, and then nothing is guarded.
 *
 * `--format` picks the output shape: `claude` (default; Claude Code, Codex, Gemini
 * CLI), `copilot`, `cursor`, or `text` (plain stdout, for Kiro).
 *
 * The kb-kit plugin registers it in hooks/hooks.json, and `kb-kit install` wires it
 * for other harnesses. Remove any copy registered in .claude/settings.local.json, or
 * every edit is validated twice.
 */

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/** Only these are worth spawning a validator for. */
const CORPUS_RE = /(^|\/)(?:source\/initiatives\/[^/]+\/initiative\.json|(?:source\/initiatives\/|source\/reports\/|wiki\/).*\.md)$/;

const parse = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
};

/** Every edited path the payload names, deduplicated. */
function editedPaths(payload) {
  const args = typeof payload.toolArgs === "string" ? parse(payload.toolArgs) : payload.toolArgs;
  const paths = [payload.tool_input, args, payload]
    .filter((o) => o && typeof o === "object")
    .flatMap((o) => [o.file_path, o.filePath, o.path]);
  // Codex edits through apply_patch, so its paths sit in the patch text.
  const patch = [payload.tool_input?.command, payload.tool_input?.input, args?.input].flat().join("\n");
  for (const m of patch.matchAll(/^\*\*\* (?:Add|Update) File: (.+)$/gm)) paths.push(m[1].trim());
  return [...new Set(paths.filter((p) => typeof p === "string" && p))];
}

function emit(context, format, event) {
  const out =
    format === "text" ? `${context}\n`
    : format === "copilot" ? JSON.stringify({ additionalContext: context })
    : format === "cursor" ? JSON.stringify({ additional_context: context })
    : JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: context } });
  process.stdout.write(out);
}

function main(raw, format) {
  const payload = parse(raw);
  if (!payload || typeof payload !== "object") return; // Malformed payload is the harness's problem, not the corpus's.
  const root = process.env.CLAUDE_PROJECT_DIR || process.env.GEMINI_PROJECT_DIR || payload.cwd || process.cwd();

  const files = editedPaths(payload).filter((p) => CORPUS_RE.test(p.split("\\").join("/")));
  if (!files.length) return;

  const tsx = join(root, "node_modules", ".bin", "tsx");
  // Workspace layout (engine 2.0) first, then the single-package layout. That guard
  // skips non-markdown paths such as initiative.json on its own.
  const found = [
    [join(root, "packages", "cli", "src", "validate-file.ts"), ["-C", "@docs-mcp/source"]],
    [join(root, "scripts", "mcp", "validate-file.ts"), []],
  ].find(([guard]) => existsSync(guard));
  if (!existsSync(tsx) || !found) return; // Not a docs-mcp workspace, or deps not installed — stay quiet.
  const [guard, flags] = found;

  const r = spawnSync(tsx, [...flags, guard, ...files], {
    cwd: root,
    encoding: "utf-8",
    timeout: 30_000,
  });

  const out = `${r.stdout || ""}${r.stderr || ""}`.trim();
  if (!out) return; // The guard is silent on a clean file.

  emit(
    `Write-time schema guard on ${files.join(", ")}:\n\n${out}\n\n` +
      `These are frontmatter/schema findings only. Fix them now — the guard does not ` +
      `re-run on its own, and cross-reference and graph checks still need the full ` +
      `\`validate\` tool.`,
    format,
    payload.hook_event_name || "PostToolUse",
  );
}

const at = process.argv.indexOf("--format");
const format = at === -1 ? "claude" : process.argv[at + 1];

let buf = "";
process.stdin.setEncoding("utf-8");
process.stdin.on("data", (d) => (buf += d));
process.stdin.on("end", () => {
  try {
    main(buf, format);
  } catch {
    // Never wedge the session over a guard.
  }
  process.exitCode = 0;
});
