/**
 * Step `workspace-files`: bring the workspace's own files to the preset's layout
 * (decisions 1, 15, 17, and 18).
 *
 * - The READMEs in `source/`, `wiki/`, `output/`, and each initiative go: the preset's one
 *   README at the root describes the layers, and the list of initiatives comes from the
 *   engine. A README byte-identical to one a workspace template shipped is deleted; any
 *   other asks, keyed by its path: answer `delete` or `keep`.
 * - The preset's root README and `templates/initiative/` are added where missing.
 * - Each initiative gets an empty `AGENTS.md` for its own rules, where missing.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, posix, relative } from "node:path";
import { presetDir } from "../../../kernel/config/preset.js";
import type { MigrationStep } from "../run.js";

const CONFIG = "docs-mcp.config.json";

/** sha256 of the README files workspace templates shipped before version 1. */
const SHIPPED_READMES = new Set([
  "d5369a3506a393c9d35de350b85ef033b2d2c2d5158532f63d1c538835263f25", // wiki/README.md
  "a9d059f2d9e05019075ec8aefecbc965748ffd75e552259d231546be67739299", // wiki/README.md, last kb-template version
  "73dd46cf29f066e6ab691ed7bd7495e2f092212175901ebe96ff9698f838d15f", // output/README.md
]);

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** Every file under a preset folder, as paths relative to the preset root. */
function presetFiles(dir: string): string[] {
  const root = presetDir();
  const out: string[] = [];
  const walk = (abs: string) => {
    for (const e of readdirSync(abs, { withFileTypes: true })) {
      const full = join(abs, e.name);
      if (e.isDirectory()) walk(full);
      else out.push(relative(root, full).split("\\").join("/"));
    }
  };
  walk(join(root, dir));
  return out.sort();
}

export const workspaceFiles: MigrationStep = {
  id: "workspace-files",
  title: "Lay out the workspace's own files as the preset does",
  run(files, ctx) {
    const config = JSON.parse(files.read(CONFIG) ?? "{}") as { roots?: { source?: string; wiki?: string } };
    const sourceRoot = config.roots?.source;
    if (!sourceRoot) return;
    const initiatives = [
      ...new Set(
        files
          .list(sourceRoot)
          .filter(p => p.endsWith("/initiative.json"))
          .map(p => p.slice(sourceRoot.length + 1).split("/")[0]),
      ),
    ];

    // The engine reads every Markdown file in the reports folder as a report, so a README
    // there can't stay: it is deleted or moved, never kept.
    const reportsReadme = posix.normalize(`${sourceRoot}/../reports/README.md`);
    const readmes = [
      `${sourceRoot.split("/")[0]}/README.md`,
      reportsReadme,
      `${config.roots?.wiki ?? "wiki"}/README.md`,
      "output/README.md",
      ...initiatives.map(slug => `${sourceRoot}/${slug}/README.md`),
    ];
    for (const path of readmes) {
      const text = files.read(path);
      if (text === null) continue;
      if (SHIPPED_READMES.has(sha256(text))) {
        files.remove(path, "removed the README a workspace template shipped; the root README describes the layers");
        continue;
      }
      const answer = ctx.answer(path);
      if (answer === "delete") files.remove(path, "removed on request; the root README describes the layers");
      else if (path === reportsReadme) {
        ctx.ask(
          path,
          `${path} would be read as a report. Answer "delete" to remove it, or move it out of the folder by hand and run the migration again.`,
        );
      } else if (answer !== "keep") {
        ctx.ask(path, `${path} differs from any README a template shipped. Answer "delete" to remove it or "keep".`);
      }
    }

    for (const rel of ["README.md", ...presetFiles("templates")]) {
      if (!files.exists(rel)) {
        files.write(rel, readFileSync(join(presetDir(), rel), "utf-8"), "added from the preset");
      }
    }
    for (const slug of initiatives) {
      const path = `${sourceRoot}/${slug}/AGENTS.md`;
      if (!files.exists(path)) files.write(path, "", "added an empty AGENTS.md for the initiative's own rules");
    }
  },
};
