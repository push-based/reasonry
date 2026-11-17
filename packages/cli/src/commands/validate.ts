/**
 * `validate` — the validation cores from the command line.
 *
 * Without `--files`: `validate [--target=<t>] [--strict] [--dirs=<d>]...` runs the same
 * orchestrator the MCP `validate` tool runs and prints the same report.
 *
 * With `--files [paths...]`: the write-time guard. A file-save or post-edit hook in an
 * editor or agent runs it so schema violations (and instance hook findings) surface in
 * the same editing session instead of at the next manual validate. With no paths it
 * validates every uncommitted corpus file (`git status --porcelain`, filtered to corpus
 * globs), which is what hooks call. Cross-reference and graph checks are deliberately
 * skipped here: they need whole-corpus state and belong in the full run. Exit code is
 * always 0 (warn-only) unless `--strict` is passed; a guard must never wedge an editor.
 */

import { relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { validateSourceCore } from "@push-based/wikiphant-core/features/validate/source.js";
import { validateWikiCore } from "@push-based/wikiphant-core/features/validate/wiki.js";
import { validate } from "@push-based/wikiphant-core/features/validate/run.js";
import { loadWorkspaceHooks } from "@push-based/wikiphant-host/hooks-loader.js";
import { createEngineFromDir } from "@push-based/wikiphant-host/engine.js";
import { uncommittedFiles } from "@push-based/wikiphant-host/git.js";
import { formatValidationReport } from "@push-based/wikiphant-mcp/tools/validate.js";
import type { CliIo } from "../main.js";

/** Corpus paths (workspace-relative, posix) the write-time guard covers: corpus markdown,
 *  plus each initiative's manifest, so an edit to a `hooks` declaration re-runs the
 *  guard and a broken hook module surfaces in the same editing session. */
export const CORPUS_RE =
  /^(?:source\/initiatives\/[^/]+\/initiative\.json|(?:source\/initiatives\/|source\/reports\/|wiki\/).*\.md)$/;

const TARGETS = ["source", "wiki", "xrefs", "initiative", "all"] as const;
type Target = (typeof TARGETS)[number];

export async function run(args: string[], io: CliIo): Promise<number> {
  let parsed: ReturnType<
    typeof parseArgs<{
      options: {
        target: { type: "string" };
        strict: { type: "boolean" };
        dirs: { type: "string"; multiple: true };
        files: { type: "boolean" };
        config: { type: "string" };
      };
      allowPositionals: true;
    }>
  >;
  try {
    parsed = parseArgs({
      args,
      options: {
        target: { type: "string" },
        strict: { type: "boolean" },
        dirs: { type: "string", multiple: true },
        files: { type: "boolean" },
        config: { type: "string" },
      },
      strict: true,
      allowPositionals: true,
    });
  } catch (err) {
    console.error(`wikiphant validate: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const strict = values.strict === true;

  if (values.files) return runFiles(positionals, strict, values.config, io);

  if (positionals.length) {
    console.error(
      `wikiphant validate: unexpected argument "${positionals[0]}" (pass --files to validate specific files)`,
    );
    return 2;
  }
  const target = (values.target ?? "all") as Target;
  if (!TARGETS.includes(target)) {
    console.error(`wikiphant validate: unknown target "${target}" (expected: ${TARGETS.join(", ")})`);
    return 2;
  }

  const engine = createEngineFromDir(io.cwd, { configPath: values.config });
  const { registry, committable, warnings } = await loadWorkspaceHooks(engine);
  let result;
  try {
    result = await validate(engine, target, { strict, dirs: values.dirs, hooks: registry, committable });
  } catch (err) {
    console.error(`wikiphant validate: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  console.log(formatValidationReport(target, result, warnings));
  return result.valid ? 0 : 1;
}

async function runFiles(paths: string[], strict: boolean, configPath: string | undefined, io: CliIo): Promise<number> {
  try {
    const engine = createEngineFromDir(io.cwd, { configPath });
    const root = engine.root;

    /** Normalize any input path to a workspace-relative posix path. */
    const toWorkspaceRel = (p: string): string => relative(root, resolve(io.cwd, p)).split("\\").join("/");

    let rawTargets = paths;
    if (!rawTargets.length) {
      const { files, error } = uncommittedFiles(root);
      if (error) {
        // Surface the failure rather than pretending the tree is clean.
        console.log(
          `wikiphant validate-file: could not read git status (${error}); skipping. Pass file paths explicitly to validate.`,
        );
        return 0;
      }
      rawTargets = files;
    }

    // Keep only corpus files; dedupe.
    const targets = new Set(rawTargets.map(toWorkspaceRel).filter(p => CORPUS_RE.test(p)));
    if (targets.size === 0) {
      return 0; // nothing in scope — stay silent (exit 0)
    }

    // Instance hooks run here too, so a domain rule fails a save, not
    // only a commit. A broken hook module is attributed to its manifest, which is never
    // a target file, so its diagnostics are printed ahead of any per-file findings.
    const { registry, committable, warnings: hostWarnings } = await loadWorkspaceHooks(engine);
    const preface: string[] = hostWarnings.map(w => `⚠️  ${w}`);
    for (const entry of registry.values()) {
      if (entry.state !== "broken") continue;
      for (const d of entry.diagnostics) preface.push(`❌ source/initiatives/${entry.slug}/initiative.json: ${d}`);
    }

    // Run the same cores the `validate` tool uses, then filter to our targets.
    // (The cores scan the whole corpus from disk, so newly-saved/uncommitted
    // files are included; we just narrow the reported issues.)
    const [source, wiki] = await Promise.all([
      validateSourceCore(engine, { hooks: registry, committable }),
      validateWikiCore(engine),
    ]);

    type Line = { file: string; errors: string[]; warnings: string[] };
    const hits: Line[] = [];
    for (const issue of [...source.issues, ...wiki.issues]) {
      if (targets.has(issue.file) && (issue.errors.length || issue.warnings.length)) {
        hits.push({ file: issue.file, errors: issue.errors, warnings: issue.warnings });
      }
    }

    const errorCount = hits.reduce((n, h) => n + h.errors.length, 0);
    const warnCount = hits.reduce((n, h) => n + h.warnings.length, 0);

    if (hits.length === 0 && preface.length === 0) {
      // Silent on success keeps the hook quiet for clean saves (exit 0).
      return 0;
    }

    const out: string[] = hits.length
      ? [`wikiphant validate-file: ${errorCount} error(s), ${warnCount} warning(s) in ${hits.length} file(s)`]
      : ["wikiphant validate-file: hook module problems"];
    if (preface.length) out.push("", ...preface);
    for (const h of hits) {
      out.push(`\n${h.file}`);
      for (const e of h.errors) out.push(`  ❌ ${e}`);
      for (const w of h.warnings) out.push(`  ⚠️  ${w}`);
    }
    out.push(
      `\nFix against the frontmatter schemas in packages/core/src/features/validate/source-schema.ts (source) and wiki-schema.ts (wiki). (xref/link checks: run the full \`validate\` tool.)`,
    );
    console.log(out.join("\n"));

    const brokenHooks = preface.some(l => l.startsWith("❌"));
    return strict && (errorCount > 0 || warnCount > 0 || brokenHooks) ? 1 : 0;
  } catch (err) {
    // A guard must never wedge the editor: report and exit clean.
    console.log(`wikiphant validate-file: skipped (${err instanceof Error ? err.message : String(err)})`);
    return 0;
  }
}
