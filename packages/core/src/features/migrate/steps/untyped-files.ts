/**
 * Step `untyped-files`: every Markdown file in a type folder is a document (decision 26),
 * so a file there without frontmatter asks, keyed by its path:
 *
 * - a date `YYYY-MM-DD` gives the file the frontmatter of the folder's named type, such as
 *   `plan`: ID `<start>-<FILE NAME>`, the title from its first heading, the type's first
 *   status, and `links: []`;
 * - `move` moves it out of the type folder into the initiative's own folder, where it is no
 *   longer a document.
 *
 * A folder without a named type, such as `decisions/`, accepts only `move`.
 */
import { posix } from "node:path";
import type { MigrationStep } from "../run.js";

const CONFIG = "docs-mcp.config.json";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type TypeBlock = { folder?: string; id?: { start?: string; form?: string }; statuses?: Array<{ name: string }> };

export const untypedFiles: MigrationStep = {
  id: "untyped-files",
  title: "Give every Markdown file in a type folder frontmatter, or move it out",
  run(files, ctx) {
    const config = JSON.parse(files.read(CONFIG) ?? "{}") as {
      roots?: { source?: string };
      types?: Record<string, TypeBlock>;
    };
    const sourceRoot = config.roots?.source;
    if (!sourceRoot || !config.types) return;
    const blocks = Object.entries(config.types);
    const folders = new Set(blocks.flatMap(([, b]) => (b.folder ? [b.folder] : [])));
    const initiatives = new Set(
      files
        .list(sourceRoot)
        .filter(p => p.endsWith("/initiative.json"))
        .map(p => p.slice(sourceRoot.length + 1).split("/")[0]),
    );

    for (const path of files.list(sourceRoot)) {
      const [slug, folder, ...rest] = path.slice(sourceRoot.length + 1).split("/");
      if (!path.endsWith(".md") || !initiatives.has(slug) || !folders.has(folder) || !rest.length) continue;
      const text = files.read(path) ?? "";
      if (text.startsWith("---")) continue;

      const named = blocks.find(([, b]) => b.folder === folder && b.id?.form === "named");
      const answer = ctx.answer(path);
      const target = `${sourceRoot}/${slug}/${rest.join("/")}`;
      if (answer === "move" && !files.exists(target)) {
        files.move(path, target, "moved out of the type folder; it is not a document");
      } else if (answer === "move") {
        ctx.ask(path, `${target} already exists. Rename one of the two files, then run the migration again.`);
      } else if (answer && DATE.test(answer) && named) {
        const [type, block] = named;
        const stem = posix.basename(path, ".md");
        const title = /^#\s+(.+)$/m.exec(text)?.[1].trim() ?? stem;
        const frontmatter = [
          `doc_type: ${type}`,
          `id: ${block.id?.start}-${stem.toUpperCase()}`,
          `title: ${JSON.stringify(title)}`,
          `status: ${block.statuses?.[0]?.name}`,
          `initiative: ${JSON.stringify(slug)}`,
          `date: ${answer}`,
          "links: []",
        ].join("\n");
        files.write(path, `---\n${frontmatter}\n---\n\n${text}`, `added ${type} frontmatter`);
      } else {
        ctx.ask(
          path,
          named
            ? `${path} has no frontmatter. Answer a date (YYYY-MM-DD) to make it a ${named[0]} document, or "move" to move it out of ${folder}/.`
            : `${path} has no frontmatter, and ${folder}/ has no named type. Answer "move" to move it out of ${folder}/.`,
        );
      }
    }
  },
};
