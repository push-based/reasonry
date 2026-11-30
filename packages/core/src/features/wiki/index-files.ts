/**
 * The wiki's `index.md` files (Open Knowledge Format v0.3, §8). Each folder that holds
 * pages lists its pages by type and its subfolders, so a reader sees what a folder offers
 * before it opens a page. The files derive from the pages, so the engine writes them on a
 * graph rebuild, and `validate` warns about one that fell behind.
 *
 * The root file keeps its frontmatter byte for byte: the bundle's metadata lives there
 * (§8.1). An `index.md` in a folder below the root has no frontmatter.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { OKF_VERSION } from "../../kernel/doc/constants.js";
import { collectFiles, walkWikiPages } from "../../kernel/fs/walk.js";
import type { Engine } from "../../kernel/engine.js";

const INDEX = "index.md";
const FRONTMATTER = /^---\r?\n[\s\S]*?\n---[ \t]*(?:\r?\n|$)/;
const DEFAULT_FRONTMATTER = `---\nokf_version: "${OKF_VERSION}"\n---\n`;

interface Entry {
  label: string;
  target: string;
  description?: string;
}

const byLabel = (a: Entry, b: Entry) => a.label.localeCompare(b.label);

function section(heading: string, entries: Entry[]): string {
  const lines = [...entries].sort(byLabel).map(e => {
    const description = e.description?.replace(/\s+/g, " ").trim();
    return `* [${e.label}](${encodeURI(e.target)})${description ? ` - ${description}` : ""}`;
  });
  return `# ${heading}\n\n${lines.join("\n")}\n`;
}

function listPush<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * Each `index.md` that differs from what the wiki's pages call for: its absolute path with
 * the content to write, or `null` for a file to remove because its folder holds no pages.
 */
export async function staleWikiIndexes(engine: Engine): Promise<Array<{ path: string; content: string | null }>> {
  const wikiRoot = engine.wikiRoot();
  if (!wikiRoot) return [];

  // Pages by folder and by type, and each folder's subfolders on the way up to the root.
  const pages = new Map<string, Map<string, Entry[]>>();
  const folders = new Map<string, Set<string>>([[wikiRoot, new Set()]]);
  for (const doc of await walkWikiPages(wikiRoot)) {
    const { type, title, description } = doc.frontmatter;
    // A file without a type is not a concept (§3.2), so no index lists it.
    if (typeof type !== "string" || !type) continue;
    let dir = dirname(doc.path);
    const file = basename(doc.path);
    const byType = pages.get(dir) ?? new Map<string, Entry[]>();
    pages.set(dir, byType);
    listPush(byType, type, {
      label: typeof title === "string" && title ? title : file.replace(/\.md$/, ""),
      target: file,
      description: typeof description === "string" ? description : undefined,
    });
    while (dir !== wikiRoot) {
      const parent = dirname(dir);
      const children = folders.get(parent) ?? new Set<string>();
      folders.set(parent, children.add(basename(dir)));
      if (!folders.has(dir)) folders.set(dir, new Set());
      dir = parent;
    }
  }

  const wanted = new Map<string, string>();
  for (const [dir, children] of folders) {
    const atRoot = dir === wikiRoot;
    const sections = [...(pages.get(dir) ?? [])]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([type, entries]) => section(type, entries));
    if (children.size) {
      // A folder under the root is an initiative: its manifest names it and says what it covers.
      const entries = [...children].map(name => {
        const manifest = atRoot ? engine.manifestConfig(name) : null;
        return { label: manifest?.name ?? name, target: `${name}/`, description: manifest?.domain };
      });
      sections.push(section(atRoot ? "Initiatives" : "Folders", entries));
    }
    const body = sections.join("\n");
    const path = join(dir, INDEX);
    if (!atRoot) {
      wanted.set(path, body);
      continue;
    }
    const current = existsSync(path) ? readFileSync(path, "utf-8") : "";
    const frontmatter = FRONTMATTER.exec(current)?.[0] ?? DEFAULT_FRONTMATTER;
    wanted.set(path, body ? `${frontmatter.trimEnd()}\n\n${body}` : frontmatter);
  }

  const stale: Array<{ path: string; content: string | null }> = [];
  for (const [path, content] of wanted) {
    if (!existsSync(path) || readFileSync(path, "utf-8") !== content) stale.push({ path, content });
  }
  for (const path of await collectFiles(wikiRoot)) {
    if (basename(path) === INDEX && !wanted.has(path)) stale.push({ path, content: null });
  }
  return stale;
}

/** Bring every `index.md` of the wiki up to date. Returns how many files changed. */
export async function writeWikiIndexes(engine: Engine): Promise<number> {
  const stale = await staleWikiIndexes(engine);
  for (const { path, content } of stale) {
    if (content === null) rmSync(path, { force: true });
    else writeFileSync(path, content, "utf-8");
  }
  return stale.length;
}
