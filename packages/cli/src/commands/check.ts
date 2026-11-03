/**
 * `check [--strict]` — the one command to run before committing.
 *
 * Every check this composes already existed and was already correct. What was missing
 * was anything that ran them: no CI, no tracked hook, no npm target. Checks that only
 * run when someone remembers are how a corpus accumulates 142 warnings without anyone
 * deciding to accept one.
 *
 *   docs-mcp check            errors fail the run; warnings are reported
 *   docs-mcp check --strict   warnings fail it too
 *
 * The strict flag is the migration path. The standing policy is zero warnings; the
 * default is lenient only while the known backlog is worked down, and the moment that
 * reaches zero the default should flip and this comment should go.
 */

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { validateSourceCore } from "@docs-mcp/core/features/validate/source.js";
import { validateXrefsCore } from "@docs-mcp/core/features/validate/xrefs.js";
import { validateWikiCore } from "@docs-mcp/core/features/validate/wiki.js";
import { validateInitiativeCore } from "@docs-mcp/core/features/validate/initiative.js";
import { checkStatus, loadGraph } from "@docs-mcp/core/features/graph/store.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { loadWorkspaceHooks } from "@docs-mcp/host/hooks-loader.js";
import { createEngineFromDir } from "@docs-mcp/host/engine.js";
import { gitTracksFile } from "@docs-mcp/host/git.js";
import type { CliIo } from "../main.js";

export interface Tally {
  name: string;
  errors: number;
  warnings: number;
  detail: string[];
}

/** The union of the issue shapes the validate cores report. */
interface CoreIssue {
  id?: string;
  file?: string;
  errors?: string[];
  warnings?: string[];
  severity?: string;
  message?: string;
  type?: string;
}

export function tally(name: string, issues: readonly CoreIssue[]): Tally {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const i of issues ?? []) {
    const id = i.id ?? i.file ?? "?";
    for (const e of i.errors ?? []) errors.push(`${id}: ${e}`);
    for (const w of i.warnings ?? []) warnings.push(`${id}: ${w}`);
    // xref/wiki cores report one flat issue with a severity rather than two arrays
    if (!i.errors && !i.warnings && i.severity) {
      (i.severity === "error" ? errors : warnings).push(`${id}: ${i.message ?? i.type}`);
    }
  }
  return { name, errors: errors.length, warnings: warnings.length, detail: errors };
}

interface GraphGate {
  line: string;
  failed: boolean;
  detail: string[];
}

/**
 * The tracked-graph gate. A graph.json that git tracks is part of what a commit ships,
 * so it must match the corpus it was built from; a stale one hands every consumer
 * (the external server, the board, instance tooling) wrong answers with no error.
 * Null when the file is absent or untracked: a workspace that ignores graph.json
 * rebuilds on demand, and its staleness is nobody else's concern.
 */
async function checkTrackedGraph(engine: Engine, root: string): Promise<GraphGate | null> {
  const rel = engine.relativePath(engine.graphPath);
  if (!existsSync(engine.graphPath) || !gitTracksFile(root, rel)) return null;
  const label = "graph".padEnd(11);
  let meta;
  try {
    meta = loadGraph(engine.graphPath).meta;
  } catch (err) {
    return {
      line: `  [FAIL] ${label} tracked but unreadable`,
      failed: true,
      detail: [err instanceof Error ? err.message : String(err)],
    };
  }
  const { fresh, changed } = await checkStatus(engine, engine.graphPath, meta);
  if (fresh) return { line: `  [ ok ] ${label} tracked, fresh`, failed: false, detail: [] };
  return {
    line: `  [FAIL] ${label} tracked, stale: ${changed.length} file(s) changed since it was built`,
    failed: true,
    detail: [
      "graph.json is tracked by git but no longer matches the corpus — run `docs-mcp graph build` and commit the result",
      ...changed.map(c => `changed: ${c}`),
    ],
  };
}

export async function run(args: string[], io: CliIo): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { strict: { type: "boolean", default: false }, config: { type: "string" } },
    strict: true,
    allowPositionals: false,
  });
  const strict = values.strict;
  const ROOT = io.cwd;

  const engine = createEngineFromDir(ROOT, { configPath: values.config });
  // Instance hooks (RFC-KI-0038): loaded once, passed to the cores that run them. A
  // broken hook module fails this run through the initiative core, on its manifest.
  const { registry: hooks, committable, warnings: hostWarnings } = await loadWorkspaceHooks(engine);

  const results: Tally[] = [];

  const source = await validateSourceCore(engine, { hooks, committable });
  results.push(tally("source", source.issues ?? []));

  results.push(tally("xrefs", validateXrefsCore(engine).issues ?? []));

  const wiki = await validateWikiCore(engine, { checkSources: true, checkIndex: true });
  results.push(tally("wiki", wiki.issues ?? []));

  const initiative = await validateInitiativeCore(engine, { hooks });
  results.push(tally("initiative", initiative.issues ?? []));

  const graph = await checkTrackedGraph(engine, ROOT);

  // The artifact link verifier is a real external oracle over the filesystem — it resolves
  // every relative reference in an authored bundle. It ships with the authoring skill and
  // nothing invoked it, which is why it sat failing.
  const verifier = resolve(ROOT, "plugins/kb-kit/skills/author-agent-artifact/scripts/verify-artifact.mjs");
  const artifactDir = resolve(ROOT, "output/ai");
  let artifactFailed = false;
  if (existsSync(verifier) && existsSync(artifactDir)) {
    const r = spawnSync(io.execPath, [verifier, "output/ai", "--quiet"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    artifactFailed = r.status !== 0;
    if (artifactFailed) {
      console.log("\nartifact link verifier:");
      console.log((r.stdout || "").trim() || (r.stderr || "").trim());
    }
  }

  const totalErrors = results.reduce((a, r) => a + r.errors, 0);
  const totalWarnings = results.reduce((a, r) => a + r.warnings, 0);

  console.log("");
  for (const r of results) {
    const flag = r.errors ? "FAIL" : r.warnings ? "warn" : " ok ";
    console.log(`  [${flag}] ${r.name.padEnd(11)} ${r.errors} error(s), ${r.warnings} warning(s)`);
  }
  console.log(`  [${artifactFailed ? "FAIL" : " ok "}] artifacts`);
  if (graph) console.log(graph.line);
  for (const w of hostWarnings) console.log(`  [warn] ${w}`);

  for (const r of results) {
    if (!r.detail.length) continue;
    console.log(`\n${r.name} errors:`);
    for (const d of r.detail) console.log(`  - ${d}`);
  }
  if (graph?.failed) {
    console.log("\ngraph errors:");
    for (const d of graph.detail) console.log(`  - ${d}`);
  }

  const failed = totalErrors > 0 || artifactFailed || graph?.failed === true || (strict && totalWarnings > 0);
  console.log(
    `\n${failed ? "FAILED" : "PASSED"} — ${totalErrors} error(s), ${totalWarnings} warning(s)` +
      (strict ? " (strict: warnings fail)" : ""),
  );
  return failed ? 1 : 0;
}
