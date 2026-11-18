/**
 * The boundary between the Wikiphant engine (packages/) and the Wikiphant plugin
 * (plugins/wikiphant/). It belongs to neither side.
 *
 * Three rules:
 *   1. engine-knows-plugin: no file in packages/ names plugins/wikiphant, the legacy
 *      .claude/skills or .claude/agents location, or a skill or brief of the plugin.
 *   2. plugin-knows-engine-internals: no file in the plugin names packages/, src/, scripts/,
 *      or tsx.
 *   3. unknown-tool: every tool the plugin names exists in the engine's tool registry.
 *
 * The test allows no exceptions: fix a violation rather than excuse it.
 */
import { describe, it, expect, afterAll } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { createTools, createReaderTools } from "@push-based/wikiphant-mcp/tools/index.js";

const ROOT = resolve(import.meta.dirname, "..");
const PLUGIN = join(ROOT, "plugins", "wikiphant");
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

/** Skill folders and brief files (references/brief-<name>.md). */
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
  return [...names];
}

const ws = new TempWorkspace();
afterAll(() => ws.cleanup());

function violations(): string[] {
  const found = new Set<string>();

  const engineRule = new RegExp(
    `plugins/wikiphant|\\.claude/(?:skills|agents)|(?<![\\w-])(?:${pluginNames().map(escape).join("|")})(?![\\w-])`,
    "g",
  );
  for (const file of files(join(ROOT, "packages"))) {
    for (const m of readFileSync(file, "utf-8").matchAll(engineRule))
      found.add(`engine-knows-plugin: ${rel(file)}: ${m[0]}`);
  }

  const registry = new Set([...createTools(ws.engine), ...createReaderTools(ws.engine)].map(t => t.name));
  const verbs = new Set([...registry].map(name => name.split("_")[0]));
  const internals = /(?<![\w.-])(?:packages|src|scripts)\/|(?<![\w.-])tsx\b/g;
  // A tool reference is an mcp__<server>__<name> string, a backticked verb_noun name whose
  // verb starts some registry tool, or a backticked one-word name after "run", "call", or
  // "then" (as in "run `search`"), the way the skills name a one-word tool.
  const toolRef = /mcp__[\w-]+?__(\w+)|`([a-z]+(?:_[a-z]+)+)(?:\(|`)|\b(?:[Rr]un|[Cc]all|then) `([a-z]+)`/g;
  for (const file of files(PLUGIN)) {
    const text = readFileSync(file, "utf-8");
    for (const m of text.matchAll(internals)) found.add(`plugin-knows-engine-internals: ${rel(file)}: ${m[0]}`);
    for (const m of text.matchAll(toolRef)) {
      const name = m[1] ?? m[2] ?? m[3];
      if (m[2] && !verbs.has(name.split("_")[0])) continue;
      if (!registry.has(name)) found.add(`unknown-tool: ${rel(file)}: ${name}`);
    }
  }
  return [...found].sort();
}

describe("engine and plugin boundary", () => {
  it("has no violation", () => {
    expect(violations()).toEqual([]);
  });
});
