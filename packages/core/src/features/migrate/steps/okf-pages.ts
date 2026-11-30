/**
 * Step `okf-pages`: store the wiki's pages as Open Knowledge Format v0.2 concepts
 *.
 *
 * The configuration gains a `wiki` block that lists the page types the engine had built in,
 * with their folders and default intents. Each page then changes like this:
 *
 * - `category` → `type`, with the same value;
 * - `sources: [ID, ...]` → `sources: [{ id, resource }, ...]`, `resource` being the
 *   source document's path from the wiki root;
 * - `last_updated` → `generated: { at: <date>T00:00:00Z, by: "process:wikiphant-migrate" }`;
 * - `last_operation` and `agent_refs` go.
 *
 * A source ID that matches no document asks, keyed by the page path. Answer `keep` to write the
 * entry with `resource` set to the ID itself: the schema accepts the page, and `validate` warns
 * that the resource isn't found until someone fixes the ID.
 */
import { posix } from "node:path";
import matter from "gray-matter";
import type { MigrationStep } from "../run.js";

const CONFIG = "wikiphant.config.json";
const RESERVED = /^(SCHEMA|index|log|README)\.md$/;

/** The page types the engine had built in before version 1. */
const LEGACY_WIKI = {
  types: {
    rule: { folder: "rules", intent: "enforce" },
    guide: { folder: "guides", intent: "execute" },
    context: { folder: "context", intent: "understand" },
    initiative: { file: "overview.md", intent: "orient" },
  },
};

type Json = Record<string, unknown>;

export const okfPages: MigrationStep = {
  id: "okf-pages",
  title: "Store wiki pages as Open Knowledge Format v0.2 concepts",
  run(files, ctx) {
    const text = files.read(CONFIG);
    if (text === null) return;
    const config = JSON.parse(text) as Json & { version?: number; roots?: { source?: string; wiki?: string } };
    // From version 3 the configuration lists no page types: the step `okf-concepts` removes them.
    if (!("wiki" in config) && (config.version ?? 0) < 3) {
      const next: Json = {};
      for (const [k, v] of Object.entries(config)) {
        if (k === "search") next.wiki = LEGACY_WIKI;
        next[k] = v;
      }
      if (!("wiki" in next)) next.wiki = LEGACY_WIKI;
      files.write(CONFIG, `${JSON.stringify(next, null, 2)}\n`, "added the wiki page types the engine had built in");
    }
    const wikiRoot = config.roots?.wiki;
    const sourceRoot = config.roots?.source;
    if (!wikiRoot || !sourceRoot) return;

    // Source-document paths by ID, and by <initiative>/<id> for the IDs that repeat.
    const pathById = new Map<string, string>();
    for (const path of files.list(sourceRoot)) {
      if (!path.endsWith(".md")) continue;
      const id = /^id:\s*["']?([^"'\n]+?)["']?\s*$/m.exec(files.read(path) ?? "")?.[1];
      if (!id) continue;
      const slug = path.slice(sourceRoot.length + 1).split("/")[0];
      if (!pathById.has(id)) pathById.set(id, path);
      pathById.set(`${slug}/${id}`, path);
    }

    for (const page of files.list(wikiRoot)) {
      if (!page.endsWith(".md") || RESERVED.test(posix.basename(page))) continue;
      const raw = files.read(page);
      if (raw === null || !raw.startsWith("---")) continue;
      const parsed = matter(raw);
      const fm: Json = parsed.data;
      if (!("category" in fm) && !("last_updated" in fm) && !("last_operation" in fm)) continue;

      const unresolved: string[] = [];
      const sources = (Array.isArray(fm.sources) ? fm.sources : []).map(entry => {
        if (entry && typeof entry === "object") return entry;
        const id = String(entry);
        const target = pathById.get(id);
        if (!target) unresolved.push(id);
        return { id, resource: target ? posix.relative(wikiRoot, target) : id };
      });
      if (unresolved.length && ctx.answer(page) !== "keep") {
        ctx.ask(
          page,
          `${page} cites ${unresolved.join(", ")}, which no source document has. Fix the IDs, or answer "keep".`,
        );
        continue;
      }

      const next: Json = {};
      for (const [k, v] of Object.entries(fm)) {
        if (k === "category") next.type = v;
        else if (k === "sources") next.sources = sources;
        else if (k === "last_updated") {
          const day = v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
          next.generated = { at: `${day}T00:00:00Z`, by: "process:wikiphant-migrate" };
        } else if (k !== "last_operation" && k !== "agent_refs") next[k] = v;
      }
      files.write(page, matter.stringify(parsed.content, next), "moved to OKF v0.2 concept fields");
    }
  },
};
