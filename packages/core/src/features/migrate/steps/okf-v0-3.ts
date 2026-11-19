/**
 * Step `okf-v0-3`: bring the wiki from Open Knowledge Format v0.2 to v0.3.
 *
 * - `index.md` declares `okf_version: "0.3"`. Its other keys and its body stay.
 * - v0.3 resolves a path without a leading `/` from the directory of its file, where v0.2
 *   resolved it from the bundle root (§13.1 of the specification). A `resource` that names
 *   a file from the wiki root and none from its page is rewritten relative to the page:
 *   the fallback §12.1 gives a consumer, applied once.
 *
 * A `resource` that names no file either way stays as it is, and `validate` warns about it.
 * Only the changed values are rewritten: the rest of a page keeps its bytes.
 */
import { posix } from "node:path";
import type { MigrationStep } from "../run.js";

const CONFIG = "wikiphant.config.json";
/**
 * A `resource` key and its path: plain or quoted, in block or flow style, or on the line
 * after a block scalar indicator such as `>-`, which is how a YAML writer stores a long path.
 */
const RESOURCE = /(\bresource:[ \t]*(?:[>|][+-]?[ \t]*\r?\n[ \t]+|["']?))([^"'\s,}]+)/g;

export const okfV03: MigrationStep = {
  id: "okf-v0-3",
  title: "Move the wiki to Open Knowledge Format v0.3",
  run(files) {
    const wiki = (JSON.parse(files.read(CONFIG) ?? "{}") as { roots?: { wiki?: string } }).roots?.wiki;
    if (!wiki) return;

    const index = `${wiki}/index.md`;
    const current = files.read(index);
    if (current !== null) {
      files.write(
        index,
        current.replace(/^(okf_version:[ \t]*)["']?0\.[12]["']?(?=[ \t]*\r?$)/m, '$1"0.3"'),
        'declares okf_version: "0.3"',
      );
    }

    for (const page of files.list(wiki)) {
      if (!page.endsWith(".md")) continue;
      const raw = files.read(page);
      const frontmatter = raw === null ? null : /^---\r?\n[\s\S]*?\n---(?=[ \t]*\r?$)/m.exec(raw);
      if (!raw || !frontmatter || frontmatter.index !== 0) continue;
      const dir = posix.dirname(page);
      const next = frontmatter[0].replace(RESOURCE, (whole, key: string, path: string) => {
        if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("/")) return whole;
        const fromRoot = posix.join(wiki, path);
        if (files.exists(posix.join(dir, path)) || !files.exists(fromRoot)) return whole;
        return key + posix.relative(dir, fromRoot);
      });
      files.write(page, next + raw.slice(frontmatter[0].length), "resource paths resolve from the page (OKF v0.3)");
    }
  },
};
