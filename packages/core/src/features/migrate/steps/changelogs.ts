/**
 * Step `changelogs`: initiative changelogs go (decision 20). `transition_status` no longer
 * writes them, and git records what changed. A changelog holds history someone wrote by
 * hand, so each one asks, keyed by its path: answer `delete` to remove it or `keep` to
 * leave it (the engine doesn't read it).
 */
import type { MigrationStep } from "../run.js";

const CONFIG = "docs-mcp.config.json";

export const changelogs: MigrationStep = {
  id: "changelogs",
  title: "Remove initiative changelogs",
  run(files, ctx) {
    const config = JSON.parse(files.read(CONFIG) ?? "{}") as { roots?: { source?: string } };
    const sourceRoot = config.roots?.source;
    if (!sourceRoot) return;
    for (const manifest of files.list(sourceRoot).filter(p => p.endsWith("/initiative.json"))) {
      const path = manifest.replace(/initiative\.json$/, "changelog.md");
      if (!files.exists(path)) continue;
      const answer = ctx.answer(path);
      if (answer === "delete") files.remove(path, "removed; transition_status no longer writes changelogs");
      else if (answer !== "keep") {
        ctx.ask(path, `${path} is no longer written by the engine. Answer "delete" to remove it or "keep".`);
      }
    }
  },
};
