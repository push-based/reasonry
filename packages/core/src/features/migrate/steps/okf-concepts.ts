/**
 * Step `okf-concepts`: the wiki's pages are plain Open Knowledge Format concepts.
 *
 * The configuration loses its `wiki` block and moves to version 3: OKF has no list of page
 * types, a type has no folder, and a page has no intent. Each page then changes like this:
 *
 * - `summary` → `description`, the key OKF reads, with the same value;
 * - `intent` and `initiative` go: a page's initiative is the folder that holds it;
 * - a page in a type's folder, such as `wiki/<slug>/rules/`, moves up to `wiki/<slug>/`,
 *   and links and `resource` paths follow. A page whose name is taken there stays: its
 *   folder is then an ordinary subfolder.
 *
 * `type` keeps its value, and only the changed lines of a page are rewritten. The pages'
 * keys are checked on every run, so that an initiative copied in from an earlier workspace
 * migrates too. The engine writes the `index.md` files on the next graph build.
 */
import { posix } from "node:path";
import { relink } from "../links.js";
import type { MigrationStep } from "../run.js";

const CONFIG = "wikiphant.config.json";
const RESERVED = /^(index|log)\.md$/;
const FRONTMATTER = /^---\r?\n[\s\S]*?\n---(?=[ \t]*\r?$)/m;
/** A `resource` key and its path, as the step `okf-v0-3` reads it. */
const RESOURCE = /(\bresource:[ \t]*(?:[>|][+-]?[ \t]*\r?\n[ \t]+|["']?))([^"'\s,}]+)/g;
/** A top-level key with the indented lines that continue its value. */
const key = (name: string) => new RegExp(`^${name}:.*\\r?\\n(?:[ \\t]+.*\\r?\\n)*`, "m");

export const okfConcepts: MigrationStep = {
  id: "okf-concepts",
  title: "Store wiki pages as plain OKF concepts, without page types or type folders",
  run(files) {
    const text = files.read(CONFIG);
    if (text === null) return;
    const config = JSON.parse(text) as Record<string, unknown> & {
      version?: number;
      roots?: { wiki?: string };
      wiki?: { types?: Record<string, { folder?: string }> };
    };

    // The folders of the page types: known only while the configuration still lists them.
    const typeFolders = new Set<string>();
    if (config.version === 2) {
      for (const block of Object.values(config.wiki?.types ?? {})) {
        if (block.folder) typeFolders.add(block.folder);
      }
      const next: Record<string, unknown> = { ...config, version: 3 };
      delete next.wiki;
      files.write(CONFIG, `${JSON.stringify(next, null, 2)}\n`, "removed the wiki page types and set version 3");
    }
    const wiki = config.roots?.wiki;
    if (!wiki) return;

    const pages = files.list(wiki).filter(p => p.endsWith(".md") && !RESERVED.test(posix.basename(p)));

    // A page in a type's folder moves up to its initiative's folder, unless two pages
    // would take one name there.
    const wanted = new Map<string, string[]>();
    for (const page of pages) {
      const [slug, folder, file, ...deeper] = page.slice(wiki.length + 1).split("/");
      if (!file || deeper.length || !typeFolders.has(folder)) continue;
      const target = `${wiki}/${slug}/${file}`;
      wanted.set(target, [...(wanted.get(target) ?? []), page]);
    }
    const moves = new Map<string, string>();
    for (const [target, from] of wanted) {
      if (from.length === 1 && !files.exists(target)) moves.set(from[0], target);
    }

    if (moves.size) {
      for (const path of files.list()) {
        const current = path.endsWith(".md") ? files.read(path) : null;
        if (current === null) continue;
        files.write(path, relink(current, path, moves), "links follow the pages that left a type folder");
      }
    }

    for (const page of pages) {
      const raw = files.read(page);
      const to = moves.get(page);
      const frontmatter = raw === null ? null : FRONTMATTER.exec(raw);
      if (raw !== null && frontmatter?.index === 0) {
        let head = frontmatter[0];
        if (/^summary:/m.test(head) && !/^description:/m.test(head)) {
          head = head
            .replace(/^summary:/m, "description:")
            .replace(key("intent"), "")
            .replace(key("initiative"), "");
        }
        if (to) {
          // A path without a leading `/` resolves from the page's folder, which changes.
          head = head.replace(RESOURCE, (whole, start: string, path: string) => {
            if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("/")) return whole;
            return start + posix.relative(posix.dirname(to), posix.join(posix.dirname(page), path));
          });
        }
        files.write(page, head + raw.slice(frontmatter[0].length), "stored as a plain OKF concept");
      }
      if (to) files.move(page, to, "moved out of a type folder");
    }
  },
};
