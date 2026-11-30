/**
 * Step `plain-type-names`: the decision and question types carry plain names.
 *
 * | In docs-mcp | In Wikiphant |
 * | --- | --- |
 * | type `adr`, label ADR, IDs `ADR-VT-0001` | type `decision`, label Decision, IDs `DEC-VT-0001` |
 * | type `rfc`, label RFC, IDs `RFC-VT-0001`, folder `proposals/` | type `question`, label Question, IDs `Q-VT-0001`, folder `questions/` |
 *
 * The configuration moves to version 2. Each document gets its type's name in `doc_type`.
 * Where the type's ID start changed, the document's ID changes in its frontmatter, in its
 * filename, and in every Markdown file and manifest that names it, and id-renames.md at the
 * workspace root lists each earlier ID with its replacement. A label, ID start, or folder the
 * workspace set itself stays, and then so do the IDs or the folder.
 *
 * The documents are scanned on every run, not only when the configuration changes, so
 * that an initiative copied in from an earlier workspace migrates too.
 */
import { posix } from "node:path";
import { CONFIG_SCHEMA_URL } from "../../../kernel/config/json-schema.js";
import { relink } from "../links.js";
import type { MigrationStep } from "../run.js";

const CONFIG = "wikiphant.config.json";
const RENAMES_FILE = "id-renames.md";

interface Rename {
  from: string;
  to: string;
  label: [string, string];
  start: [string, string];
  folder?: [string, string];
}
const TYPES: Rename[] = [
  { from: "adr", to: "decision", label: ["ADR", "Decision"], start: ["ADR", "DEC"] },
  { from: "rfc", to: "question", label: ["RFC", "Question"], start: ["RFC", "Q"], folder: ["proposals", "questions"] },
];

type Json = Record<string, unknown>;
type Block = { label?: string; id?: { start?: string }; folder?: string };
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;
const DOC_TYPE = /^(doc_type:\s*["']?)(adr|rfc)(["']?\s*)$/m;
/** The trust note of a citation, such as `(rfc, open)`. */
const TRUST_NOTE = /\((adr|rfc)(, [a-z][a-z-]*\))/g;
const ROW = /^\| (\S+) \| (\S+) \| (.+) \|$/gm;
const typeName = (old: string) => TYPES.find(t => t.from === old)?.to ?? old;

export const plainTypeNames: MigrationStep = {
  id: "plain-type-names",
  title: "Name the document types decision and question",
  run(files, ctx) {
    const text = files.read(CONFIG);
    if (text === null) return;
    let config = JSON.parse(text) as {
      version?: number;
      $schema?: unknown;
      roots?: Json;
      types?: Record<string, Block>;
    };
    if (!isObject(config.types) || typeof config.roots?.source !== "string") return;
    const sourceRoot = config.roots.source;
    const wikiRoot = typeof config.roots.wiki === "string" ? config.roots.wiki : "wiki";

    if (config.version === 1) {
      const clash = TYPES.find(t => t.from in config.types! && t.to in config.types!);
      if (clash) {
        ctx.ask(
          CONFIG,
          `${CONFIG} has both the ${clash.from} type and a ${clash.to} type. Rename or remove your ${clash.to} type, then run the migration again.`,
        );
        return;
      }
      const types: Record<string, Block> = {};
      for (const [name, block] of Object.entries(config.types)) {
        const t = TYPES.find(r => r.from === name);
        if (!t) {
          types[name] = block;
          continue;
        }
        const next = { ...block };
        if (next.label === t.label[0]) next.label = t.label[1];
        if (next.id?.start === t.start[0]) next.id = { ...next.id, start: t.start[1] };
        if (t.folder && next.folder === t.folder[0]) next.folder = t.folder[1];
        types[t.to] = next;
      }
      config = { ...config, version: 2, types };
      if (typeof config.$schema === "string" && config.$schema.includes("/schema/")) config.$schema = CONFIG_SCHEMA_URL;
      files.write(
        CONFIG,
        `${JSON.stringify(config, null, 2)}\n`,
        "renamed the adr and rfc types to decision and question, and set version 2",
      );
    }
    if ((config.version ?? 0) < 2) return;
    const types = config.types!;

    // IDs change only where the type has the start this step gives it.
    const starts = new Map(TYPES.filter(t => types[t.to]?.id?.start === t.start[1]).map(t => t.start));
    const prefixes = files
      .list(sourceRoot)
      .filter(p => p.endsWith("/initiative.json"))
      .flatMap(p => {
        try {
          const prefix = (JSON.parse(files.read(p) ?? "{}") as { prefix?: unknown }).prefix;
          return typeof prefix === "string" && /^[A-Z][A-Z0-9]*$/.test(prefix) ? [prefix] : [];
        } catch {
          return [];
        }
      });
    const ID =
      starts.size && prefixes.length
        ? new RegExp(`\\b(${[...starts.keys()].join("|")})-((?:${prefixes.join("|")})-\\d{3,4})\\b`, "g")
        : null;
    const renameIds = (s: string) =>
      ID ? s.replace(ID, (_, start: string, rest: string) => `${starts.get(start)}-${rest}`) : s;

    // A folder moves only where the type has the folder this step gives it and no type keeps the earlier one.
    const folders = new Map(
      TYPES.flatMap(t =>
        t.folder && types[t.to]?.folder === t.folder[1] && !Object.values(types).some(b => b.folder === t.folder![0])
          ? [t.folder]
          : [],
      ),
    );

    // A moved folder inside a path that is not a Markdown link, such as a wiki page's `resource`.
    const startsNow = TYPES.flatMap(t => (t.folder && folders.has(t.folder[0]) ? [types[t.to]?.id?.start ?? ""] : []));
    const FOLDER =
      folders.size && prefixes.length
        ? new RegExp(
            `\\b(${[...folders.keys()].join("|")})/(?=(?:${startsNow.join("|")})-(?:${prefixes.join("|")})-\\d)`,
            "g",
          )
        : null;
    const renameFolders = (s: string) =>
      FOLDER ? s.replace(FOLDER, (_, folder: string) => `${folders.get(folder)}/`) : s;

    const moves = new Map<string, string>();
    for (const path of files.list(sourceRoot)) {
      const [slug, folder, ...rest] = path.slice(sourceRoot.length + 1).split("/");
      if (!rest.length) continue;
      rest[rest.length - 1] = renameIds(rest[rest.length - 1]);
      const target = [sourceRoot, slug, folders.get(folder) ?? folder, ...rest].join("/");
      if (target === path) continue;
      if (files.exists(target)) {
        ctx.ask(path, `${target} already exists. Rename one of the two files, then run the migration again.`);
        continue;
      }
      moves.set(path, target);
    }

    // The documents: the source tree, the reports beside the initiatives, the wiki, the
    // output folder, and the Markdown files at the workspace root.
    const top = sourceRoot.split("/")[0];
    const scanned = new Set([
      ...files.list(top),
      ...files.list(wikiRoot),
      ...files.list("output"),
      ...files.list().filter(p => !p.includes("/")),
    ]);
    const renamed = new Map<string, { to: string; path: string }>();
    for (const path of [...scanned].sort()) {
      if (path === RENAMES_FILE || !(path.endsWith(".md") || posix.basename(path) === "initiative.json")) continue;
      const content = files.read(path);
      if (content === null) continue;
      let next = path.endsWith(".md") ? relink(content, path, moves) : content;
      const fm = FRONTMATTER.exec(next)?.[1];
      if (fm && DOC_TYPE.test(fm)) {
        const typed = fm.replace(DOC_TYPE, (_, a: string, old: string, b: string) => `${a}${typeName(old)}${b}`);
        next = next.replace(fm, () => typed);
      }
      const id = fm && /^id:\s*["']?([^"'\n]*?)["']?\s*$/m.exec(fm)?.[1];
      if (id && renameIds(id) !== id) renamed.set(id, { to: renameIds(id), path: moves.get(path) ?? path });
      next = renameFolders(renameIds(next)).replace(
        TRUST_NOTE,
        (_, old: string, rest: string) => `(${typeName(old)}${rest}`,
      );
      if (next !== content) files.write(path, next, "wrote the type's name and the renamed IDs");
    }
    for (const [from, to] of moves) files.move(from, to, "renamed with the document's ID or its type's folder");

    if (!renamed.size) return;
    for (const m of (files.read(RENAMES_FILE) ?? "").matchAll(ROW)) {
      if (!renamed.has(m[1]) && !m[1].startsWith("-")) renamed.set(m[1], { to: m[2], path: m[3] });
    }
    const rows = [...renamed]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([from, r]) => `| ${from} | ${r.to} | ${r.path} |`);
    files.write(
      RENAMES_FILE,
      [
        "# Renamed document IDs",
        "",
        "The migration from docs-mcp to Wikiphant renamed the ID starts of the decision and question",
        "types. The following table lists each earlier ID, the ID that replaced it, and the document's",
        "file. To find a document from a reference written before the migration, search this file for",
        "the earlier ID.",
        "",
        "| Earlier ID | ID | File |",
        "| --- | --- | --- |",
        ...rows,
        "",
      ].join("\n"),
      `listed ${renamed.size} renamed ID(s)`,
    );
  },
};
