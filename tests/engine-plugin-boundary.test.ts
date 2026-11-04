/**
 * The boundary between the docs-mcp engine (packages/) and the kb-kit plugin
 * (plugins/kb-kit/), decision 38 in decoupling-decisions.md. It belongs to neither side.
 *
 * Three rules:
 *   1. engine-knows-plugin: no file in packages/ names plugins/kb-kit, the legacy
 *      .claude/skills or .claude/agents location, or a skill, agent, or
 *      brief of the plugin.
 *   2. plugin-knows-engine-internals: no file in the plugin names packages/, src/, scripts/,
 *      or tsx.
 *   3. unknown-tool: every tool the plugin names exists in the engine's tool registry.
 *
 * boundary-known-violations.json lists the violations the refactor has yet to remove. A
 * violation missing from the list fails the test, and so does a listed one that no longer
 * occurs: the list only shrinks, and it is empty when the refactor ends.
 */
import { describe, it, expect, afterAll } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { TempWorkspace } from "@docs-mcp/test-utils";
import { createTools, createExternalTools } from "@docs-mcp/mcp/tools/index.js";

const ROOT = resolve(import.meta.dirname, "..");
const PLUGIN = join(ROOT, "plugins", "kb-kit");
const KNOWN = join(import.meta.dirname, "boundary-known-violations.json");
const TEXT = /\.(ts|js|mjs|cjs|json|md|html|css|ya?ml)$/;

const rel = (abs: string) => relative(ROOT, abs).split("\\").join("/");

function files(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== "dist") out.push(...files(full));
    } else if (TEXT.test(entry.name)) out.push(full);
  }
  return out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Skill folders, agent files, and brief files (references/brief-<name>.md, after stage 5). */
function pluginNames(): string[] {
  const names = new Set<string>();
  const skills = join(PLUGIN, "skills");
  for (const skill of readdirSync(skills, { withFileTypes: true })) {
    if (!skill.isDirectory()) continue;
    names.add(skill.name);
    const refs = join(skills, skill.name, "references");
    if (!existsSync(refs)) continue;
    for (const f of readdirSync(refs)) {
      const m = f.match(/^brief-(.+)\.md$/);
      if (m) names.add(m[1]);
    }
  }
  const agents = join(PLUGIN, "agents");
  if (existsSync(agents)) for (const f of readdirSync(agents)) if (f.endsWith(".md")) names.add(basename(f, ".md"));
  return [...names];
}

const ws = new TempWorkspace();
afterAll(() => ws.cleanup());

function violations(): string[] {
  const found = new Set<string>();

  const engineRule = new RegExp(
    `plugins/kb-kit|\\.claude/(?:skills|agents)|(?<![\\w-])(?:${pluginNames().map(escape).join("|")})(?![\\w-])`,
    "g",
  );
  for (const file of files(join(ROOT, "packages"))) {
    for (const m of readFileSync(file, "utf-8").matchAll(engineRule))
      found.add(`engine-knows-plugin: ${rel(file)}: ${m[0]}`);
  }

  const registry = new Set([...createTools(ws.engine), ...createExternalTools(ws.engine)].map(t => t.name));
  const verbs = new Set([...registry].map(name => name.split("_")[0]));
  const internals = /(?<![\w.-])(?:packages|src|scripts)\/|(?<![\w.-])tsx\b/g;
  // ponytail: a tool reference is an mcp__<server>__<name> string or a backticked
  // verb_noun name whose verb starts some registry tool. Bare one-word names such as
  // `search` go unchecked; match prose sentences if a renamed one-word tool slips through.
  const toolRef = /mcp__[\w-]+?__(\w+)|`([a-z]+(?:_[a-z]+)+)(?:\(|`)/g;
  for (const file of files(PLUGIN)) {
    const text = readFileSync(file, "utf-8");
    for (const m of text.matchAll(internals)) found.add(`plugin-knows-engine-internals: ${rel(file)}: ${m[0]}`);
    for (const m of text.matchAll(toolRef)) {
      const name = m[1] ?? m[2];
      if (m[2] && !verbs.has(name.split("_")[0])) continue;
      if (!registry.has(name)) found.add(`unknown-tool: ${rel(file)}: ${name}`);
    }
  }
  return [...found].sort();
}

describe("engine and plugin boundary", () => {
  const actual = violations();
  const known = JSON.parse(readFileSync(KNOWN, "utf-8")) as string[];

  it("has no violation outside the known list", () => {
    expect(actual.filter(v => !known.includes(v))).toEqual([]);
  });

  it("lists no violation that is gone: delete these entries from boundary-known-violations.json", () => {
    expect(known.filter(v => !actual.includes(v))).toEqual([]);
  });
});
