#!/usr/bin/env node
// ── wikiphant-skills.mjs ───────────────────────────────────────────────────────────────
//
// Installs Wikiphant into a project for an agent harness other than Claude Code.
//
// WHY: Claude Code installs the plugin natively, with the Wikiphant Keeper server from the
// plugin's .mcp.json. The other harnesses read the same Agent Skills folders but
// register MCP servers in their own files. This script copies the skills, registers
// the Wikiphant Keeper server, and starts a workspace from the engine's preset when the
// project has none.
//
// Rules:
// - Writes only inside the project directory, in the target's own files.
// - Replaces what it owns: skill folders of the same name and the `wikiphant-keeper` server
//   entry. Every other entry in a shared config stays.
// - The engine's major version lives in ENGINE_MAJOR alone. The plugin's .mcp.json
//   repeats the command, and the self-test checks that the two agree.
//
// Usage:
//   node wikiphant-skills.mjs install --target <harness>[,<harness>...] [--dir <project>] [--dry-run]
//   node wikiphant-skills.mjs targets
//   node wikiphant-skills.mjs --self-test

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// ── The engine ───────────────────────────────────────────────────────────────

/** The Wikiphant engine major version this Wikiphant release works with. */
export const ENGINE_MAJOR = 2;
const ENGINE = `@push-based/wikiphant@${ENGINE_MAJOR}`;

/** The maintainer server. npx prefers a matching engine the project already installed. */
export const SERVER = { name: "wikiphant-keeper", command: "npx", args: ["-y", ENGINE, "serve"] };

/** Starts a workspace from the engine's preset. */
function runInit(project) {
  const r = spawnSync("npx", ["-y", ENGINE, "init", project], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`npx ${ENGINE} init failed; run it yourself, then install again`);
}

// ── Targets ──────────────────────────────────────────────────────────────────
//
// Each target names its skills folder and the file that registers the server. `mcp`
// returns that file's new content from its current content.

const jsonEntry = (key, entry) => (text) => {
  let config = {};
  try {
    config = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`can't parse the existing file as JSON; add the ${SERVER.name} server by hand: ${JSON.stringify(entry)}`);
  }
  return `${JSON.stringify({ ...config, [key]: { ...config[key], [SERVER.name]: entry } }, null, 2)}\n`;
};

// TOML without a parser: drop our own table, then append it again.
export function tomlEntry(text = "") {
  const table = `[mcp_servers.${SERVER.name}]`;
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.trim() === table);
  if (start >= 0) {
    let end = lines.findIndex((l, i) => i > start && l.trim().startsWith("["));
    if (end < 0) end = lines.length;
    lines.splice(start, end - start);
  }
  const kept = lines.join("\n").trimEnd();
  const ours = `${table}\ncommand = ${JSON.stringify(SERVER.command)}\nargs = ${JSON.stringify(SERVER.args)}\n`;
  return kept ? `${kept}\n\n${ours}` : ours;
}

const stdio = { command: SERVER.command, args: SERVER.args };

export const TARGETS = {
  codex: { skills: ".agents/skills", mcp: [".codex/config.toml", tomlEntry], note: "Codex reads .codex/config.toml in trusted projects only." },
  copilot: { skills: ".agents/skills", mcp: [".vscode/mcp.json", jsonEntry("servers", { type: "stdio", ...stdio })] },
  cursor: { skills: ".agents/skills", mcp: [".cursor/mcp.json", jsonEntry("mcpServers", { type: "stdio", ...stdio })] },
  gemini: { skills: ".agents/skills", mcp: [".gemini/settings.json", jsonEntry("mcpServers", stdio)] },
  opencode: {
    skills: ".agents/skills",
    mcp: ["opencode.json", jsonEntry("mcp", { type: "local", command: [SERVER.command, ...SERVER.args], enabled: true })],
  },
  kiro: { skills: ".kiro/skills", mcp: [".kiro/settings/mcp.json", jsonEntry("mcpServers", stdio)] },
};

// ── Install ──────────────────────────────────────────────────────────────────

export function install(name, project, { dryRun = false, init = runInit } = {}) {
  const t = TARGETS[name];
  if (!t) throw new Error(`unknown target "${name}" (known: ${Object.keys(TARGETS).join(", ")})`);
  const written = [];

  // A workspace is the project itself, or its `wikiphant` folder: the engine reads either.
  if (!["", "wikiphant"].some(dir => existsSync(join(project, dir, "wikiphant.config.json")))) {
    written.push("wikiphant init: the engine's preset");
    if (!dryRun) init(project);
  }

  for (const skill of readdirSync(join(ROOT, "skills"))) {
    if (skill.startsWith(".")) continue;
    const rel = join(t.skills, skill);
    written.push(`${rel}/`);
    if (dryRun) continue;
    rmSync(join(project, rel), { recursive: true, force: true });
    cpSync(join(ROOT, "skills", skill), join(project, rel), { recursive: true, filter: (p) => !p.endsWith(".DS_Store") });
  }

  const [rel, update] = t.mcp;
  const path = join(project, rel);
  const next = update(existsSync(path) ? readFileSync(path, "utf8") : "");
  written.push(rel);
  if (!dryRun) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, next);
  }
  return written;
}

// ── Self-test ────────────────────────────────────────────────────────────────

function selfTest() {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const plugin = JSON.parse(readFileSync(join(ROOT, ".claude-plugin", "plugin.json"), "utf8"));
  assert.equal(pkg.version, plugin.version, "package.json and plugin.json versions match");

  const mcp = JSON.parse(readFileSync(join(ROOT, ".mcp.json"), "utf8"));
  assert.deepEqual(mcp.mcpServers[SERVER.name], stdio, ".mcp.json starts the engine major ENGINE_MAJOR names");
  const skills = join(ROOT, "skills");
  for (const file of readdirSync(skills, { recursive: true }).filter(f => f.endsWith(".md"))) {
    for (const [ref, major] of readFileSync(join(skills, file), "utf8").matchAll(/@push-based\/wikiphant@(\d+)/g))
      assert.equal(Number(major), ENGINE_MAJOR, `skills/${file} names ${ref}, not the engine major ENGINE_MAJOR names`);
  }

  const toml = tomlEntry(tomlEntry('model = "x"\n\n[mcp_servers.other]\ncommand = "o"\n'));
  assert.equal(toml.match(/\[mcp_servers\.wikiphant-keeper\]/g).length, 1, "toml: one entry after two runs");
  assert.match(toml, /\[mcp_servers\.other\]\ncommand = "o"/, "toml: other servers stay");

  const project = mkdtempSync(join(tmpdir(), "wikiphant-test-"));
  try {
    mkdirSync(join(project, ".gemini"));
    writeFileSync(join(project, ".gemini/settings.json"), JSON.stringify({ theme: "kept", mcpServers: { other: { command: "o" } } }));
    let inits = 0;
    const init = (dir) => {
      inits++;
      writeFileSync(join(dir, "wikiphant.config.json"), "{}");
    };
    for (const name of Object.keys(TARGETS)) {
      install(name, project, { init });
      install(name, project, { init }); // Twice: the second run must not duplicate anything.
      assert.ok(existsSync(join(project, TARGETS[name].skills, "maintain-source/SKILL.md")), `${name}: skills`);
      const registered = readFileSync(join(project, TARGETS[name].mcp[0]), "utf8");
      assert.equal(registered.split(ENGINE).length - 1, 1, `${name}: one server entry`);
    }
    assert.equal(inits, 1, "the preset is copied once, into a project without a workspace");
    rmSync(join(project, "wikiphant.config.json"));
    mkdirSync(join(project, "wikiphant"));
    writeFileSync(join(project, "wikiphant/wikiphant.config.json"), "{}");
    install("codex", project, { init });
    assert.equal(inits, 1, "a project with a workspace in its wikiphant folder gets no second one");
    const gemini = JSON.parse(readFileSync(join(project, ".gemini/settings.json"), "utf8"));
    assert.equal(gemini.theme, "kept", "gemini settings keep other keys");
    assert.deepEqual(gemini.mcpServers.other, { command: "o" }, "gemini settings keep other servers");
    console.log("self-test passed");
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

// ── CLI ──────────────────────────────────────────────────────────────────────

function main(argv) {
  const opt = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  if (argv.includes("--self-test")) return selfTest();
  if (argv[0] === "targets") {
    for (const [name, t] of Object.entries(TARGETS)) console.log(`${name.padEnd(9)} skills in ${t.skills}, server in ${t.mcp[0]}`);
    return;
  }
  const usage = "usage: wikiphant-skills install --target <harness>[,<harness>...] [--dir <project>] [--dry-run]\n       wikiphant-skills targets\n\nClaude Code: install the plugin instead (claude plugin install wikiphant@wikiphant).";
  if (argv.includes("--help") || argv.includes("-h")) return console.log(usage);
  if (argv[0] !== "install" || !opt("--target")) {
    console.error(usage);
    process.exitCode = 2;
    return;
  }
  const project = resolve(opt("--dir") ?? ".");
  const dryRun = argv.includes("--dry-run");
  const names = opt("--target").split(",").map((n) => n.trim());
  const unknown = names.filter((n) => !TARGETS[n]);
  if (unknown.length) {
    console.error(`wikiphant-skills: unknown target ${unknown.join(", ")} (known: ${Object.keys(TARGETS).join(", ")})`);
    process.exitCode = 2;
    return;
  }
  for (const name of names) {
    const written = install(name, project, { dryRun });
    console.log(`\n== ${name} → ${project}${dryRun ? " (dry run)" : ""}`);
    for (const p of written) console.log(`   ${p}`);
    if (TARGETS[name].note) console.log(`   ${TARGETS[name].note}`);
  }
}

main(process.argv.slice(2));
