/**
 * Initiative scaffolding (decision 16): copy the workspace's own `templates/initiative/`
 * into `<source>/<slug>/` and fill its placeholders: `{{name}}`, `{{prefix}}`, `{{slug}}`,
 * `{{domain}}`, and `{{date}}`. A value inside a double-quoted JSON or YAML string is
 * escaped for it. Type folders are not created: `scaffold_document` creates a folder when
 * its first document arrives. Dry-run by default.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { initiativeDir, INITIATIVE_CONFIG_FILE } from "../../kernel/config/layout.js";
import { getInitiativeSlugs } from "../../kernel/fs/walk.js";
import { today } from "../../kernel/utils.js";
import type { Engine } from "../../kernel/engine.js";
import { invalidateCache } from "./store.js";
import { invalidateIndex } from "../search/search.js";

/** The initiative template, relative to the workspace root. */
export const INITIATIVE_TEMPLATE_DIR = "templates/initiative";

export interface ScaffoldInitiativeOptions {
  slug: string;
  name: string;
  /** The initiative's part of every numbered ID: "VT" in ADR-VT-0001. */
  prefix: string;
  /** One phrase on which work needs this knowledge base. */
  domain: string;
  tags?: string[];
  execute?: boolean;
}

export interface ScaffoldInitiativeResult {
  slug: string;
  /** The files written (or to be written), workspace-relative, with their content. */
  files: Array<{ path: string; content: string }>;
  executed: boolean;
}

async function listFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(full)));
    else out.push(full);
  }
  return out.sort();
}

/** Replace `{{key}}` with its value, JSON-escaped inside a double-quoted string. */
function fill(text: string, values: Record<string, string>): string {
  const put = (key: string, escape: boolean) => {
    const v = values[key];
    if (v === undefined) return `{{${key}}}`;
    return escape ? JSON.stringify(v).slice(1, -1) : v;
  };
  return text.replace(
    /"((?:[^"\\\n]|\\.)*)"|\{\{(\w+)\}\}/g,
    (m, quoted: string | undefined, key: string | undefined) =>
      quoted !== undefined ? `"${quoted.replace(/\{\{(\w+)\}\}/g, (_, k: string) => put(k, true))}"` : put(key!, false),
  );
}

export async function scaffoldInitiative(
  engine: Engine,
  opts: ScaffoldInitiativeOptions,
): Promise<ScaffoldInitiativeResult> {
  const { slug, name, prefix, domain, tags, execute = false } = opts;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    throw new Error(`Invalid slug "${slug}": use lower-case letters, digits, and hyphens.`);
  }
  if (!/^[A-Z][A-Z0-9]*$/.test(prefix)) {
    throw new Error(`Invalid prefix "${prefix}": use upper-case letters and digits, such as VT.`);
  }
  if (!name.trim() || !domain.trim()) throw new Error("name and domain must not be empty.");
  const target = initiativeDir(engine.sourceRoot, slug);
  if (existsSync(target)) throw new Error(`${engine.relativePath(target)} already exists.`);
  const owner = getInitiativeSlugs(engine).find(s => engine.manifestConfig(s)?.prefix === prefix);
  if (owner) throw new Error(`The prefix "${prefix}" belongs to the initiative "${owner}".`);
  const templateDir = join(engine.root, INITIATIVE_TEMPLATE_DIR);
  if (!existsSync(templateDir)) {
    throw new Error(`The workspace has no ${INITIATIVE_TEMPLATE_DIR}/. Run docs-mcp migrate to add it.`);
  }

  const values = { name, prefix, slug, domain, date: today() };
  const files: ScaffoldInitiativeResult["files"] = [];
  for (const src of await listFiles(templateDir)) {
    const rel = relative(templateDir, src);
    let content = fill(await readFile(src, "utf-8"), values);
    if (rel === INITIATIVE_CONFIG_FILE && tags?.length) {
      content = `${JSON.stringify({ ...JSON.parse(content), tags }, null, 2)}\n`;
    }
    files.push({ path: engine.relativePath(join(target, rel)), content });
  }

  if (execute) {
    for (const f of files) {
      const abs = join(engine.root, f.path);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, f.content, "utf-8");
    }
    engine.invalidateManifests();
    invalidateCache(engine);
    invalidateIndex(engine);
  }
  return { slug, files, executed: execute };
}
