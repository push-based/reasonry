/**
 * Step `flat-decisions`: move every document out of a subfolder of its type's folder,
 * such as `decisions/accepted/`, into the type's folder itself. The status
 * already lives in the frontmatter; the folder only repeated it.
 *
 * Relative Markdown links follow the move, in every Markdown file of the workspace: a link
 * is re-pointed at the file's new place, and a link inside a moved file is re-based on the
 * file's new folder. The later step `bare-id-links` turns links to documents into bare IDs.
 * A name collision asks a question keyed by the old path.
 */
import type { MigrationStep } from "../run.js";
import { relink } from "../links.js";

const CONFIG = "wikiphant.config.json";

type TypeBlock = { folder?: string };

export const flatDecisions: MigrationStep = {
  id: "flat-decisions",
  title: "Keep each type's documents directly in its folder",
  run(files, ctx) {
    const config = JSON.parse(files.read(CONFIG) ?? "{}") as {
      roots?: { source?: string };
      types?: Record<string, TypeBlock>;
    };
    const sourceRoot = config.roots?.source;
    if (!sourceRoot || !config.types) return;
    // `proposals` was the folder of open questions before step plain-type-names renamed it.
    const folders = new Set([...Object.values(config.types).flatMap(b => (b.folder ? [b.folder] : [])), "proposals"]);

    // Plan the moves: <source>/<initiative>/<folder>/<sub...>/<file> → <source>/<initiative>/<folder>/<file>.
    const moves = new Map<string, string>();
    const taken = new Set(files.list(sourceRoot));
    for (const path of files.list(sourceRoot)) {
      if (!path.endsWith(".md")) continue;
      const parts = path.slice(sourceRoot.length + 1).split("/");
      if (parts.length <= 3 || !folders.has(parts[1])) continue;
      const target = `${sourceRoot}/${parts[0]}/${parts[1]}/${parts[parts.length - 1]}`;
      if (taken.has(target) && ctx.answer(path) === undefined) {
        ctx.ask(path, `${target} already exists. Rename one of the two files, then run the migration again.`);
        continue;
      }
      if (taken.has(target)) continue;
      taken.add(target);
      moves.set(path, target);
    }
    if (!moves.size) return;

    // Rewrite links in every Markdown file, judging each link from the file's old place.
    for (const path of files.list()) {
      if (!path.endsWith(".md")) continue;
      const text = files.read(path);
      if (text === null) continue;
      const next = relink(text, path, moves);
      if (next !== text) files.write(path, next, "rewrote links to moved documents");
    }
    for (const [from, to] of moves) files.move(from, to, "moved out of a status subfolder");
  },
};
