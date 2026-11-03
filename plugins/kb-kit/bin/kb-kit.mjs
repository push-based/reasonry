#!/usr/bin/env node
// ── kb-kit.mjs ───────────────────────────────────────────────────────────────
//
// Installs kb-kit into a project for an agent harness other than Claude Code.
//
// WHY: Claude Code installs the plugin natively (see MIGRATION.md). The other
// harnesses read the same Agent Skills folders, but each wants subagents and
// hooks in its own format. This script copies the skills, rewrites each agent
// for the target, and wires the write-time validation hook.
//
// Rules:
// - Writes only inside the project directory, in the target's own folders.
// - Replaces what it owns: skill folders and agents of the same name, the hook
//   script, and its own hook entry. Every other entry in a shared config stays.
// - Agent `tools` hold Claude Code names. A target that can't map them gets the
//   agent without them, so read-only rests on the agent's own instructions.
// - Hook commands use paths relative to the project root, so start the harness
//   there.
//
// Usage:
//   node kb-kit.mjs install --target <harness>[,<harness>...] [--dir <project>] [--dry-run]
//   node kb-kit.mjs targets
//   node kb-kit.mjs --self-test

import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = join(ROOT, "hooks", "validate-edited-file.mjs");
const MARK = "kb-kit/validate-edited-file.mjs"; // Identifies our hook entries in shared configs.

// ── Agents ───────────────────────────────────────────────────────────────────

export function parseAgent(text) {
  const [, head, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  if (head === undefined) throw new Error("agent file has no frontmatter");
  const meta = {};
  let key;
  for (const line of head.split("\n")) {
    const kv = /^([\w-]+):\s*(.*)$/.exec(line);
    if (kv) meta[(key = kv[1])] = /^[>|]-?$/.test(kv[2]) ? "" : kv[2].replace(/^"(.*)"$/, "$1");
    else if (key && line.trim()) meta[key] = `${meta[key]} ${line.trim()}`.trim();
  }
  const tools = meta.tools ? meta.tools.split(",").map((t) => t.trim()) : [];
  return { name: meta.name, description: meta.description, tools, body: body.trim() };
}

// YAML is a superset of JSON, so JSON values make valid frontmatter.
const frontmatter = (meta, body) =>
  `---\n${Object.entries(meta)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join("\n")}\n---\n\n${body}\n`;

const mcp = (tools) => tools.filter((t) => t.startsWith("mcp__"));
const shell = (a) => a.tools.includes("Bash");

function codexAgent(a) {
  if (a.body.includes("'''")) throw new Error(`${a.name}: the prompt contains ''' and can't be a TOML literal string`);
  return `name = ${JSON.stringify(a.name)}\ndescription = ${JSON.stringify(a.description)}\ndeveloper_instructions = '''\n${a.body}\n'''\n`;
}

// ── Targets ──────────────────────────────────────────────────────────────────
//
// Each target names its skills folder, how to write one agent, and the hook files.
// `hookConfig` is a file of its own; `hookMerge` adds one entry to a shared config.

const script = (dir) => `${dir}/${MARK}`;

export const TARGETS = {
  codex: {
    skills: ".agents/skills",
    agent: (a) => [`.codex/agents/${a.name}.toml`, codexAgent(a)],
    hookDir: ".codex",
    hookMerge: [".codex/hooks.json", "PostToolUse", {
      matcher: "apply_patch|Edit|Write",
      hooks: [{ type: "command", command: `node ${script(".codex")}`, timeout: 45 }],
    }],
    note: "Trust the hook in /hooks before it runs.",
  },
  copilot: {
    skills: ".agents/skills",
    agent: (a) => [
      `.github/agents/${a.name}.agent.md`,
      frontmatter({ name: a.name, description: a.description, tools: a.tools.map((t) => t.replace(/^mcp__(.+?)__/, "$1/")) }, a.body),
    ],
    hookDir: ".github",
    hookConfig: [".github/hooks/kb-kit.json", {
      version: 1,
      hooks: {
        postToolUse: [{
          type: "command",
          bash: `node ${script(".github")} --format copilot`,
          powershell: `node ${script(".github")} --format copilot`,
          timeoutSec: 45,
        }],
      },
    }],
  },
  cursor: {
    skills: ".agents/skills",
    agent: (a) => [
      `.cursor/agents/${a.name}.md`,
      frontmatter({ name: a.name, description: a.description, model: "inherit", readonly: !shell(a) }, a.body),
    ],
    hookDir: ".cursor",
    hookMerge: [".cursor/hooks.json", "postToolUse", { command: `node ${script(".cursor")} --format cursor` }, { version: 1 }],
  },
  gemini: {
    skills: ".agents/skills",
    agent: (a) => [`.gemini/agents/${a.name}.md`, frontmatter({ name: a.name, description: a.description }, a.body)],
    hookDir: ".gemini",
    hookMerge: [".gemini/settings.json", "AfterTool", {
      matcher: "write_file|replace",
      hooks: [{ type: "command", command: `node ${script(".gemini")}`, timeout: 45_000 }],
    }],
  },
  opencode: {
    skills: ".agents/skills",
    agent: (a) => [
      `.opencode/agents/${a.name}.md`,
      frontmatter({ description: a.description, mode: "subagent", permission: { edit: "deny", bash: shell(a) ? "allow" : "deny" } }, a.body),
    ],
    hookDir: ".opencode",
    hookPlugin: [".opencode/plugins/kb-kit.js", `// kb-kit: runs the write-time validation guard after OpenCode edits a file.
import { spawnSync } from "node:child_process";
import { join } from "node:path";

export const KbKitValidate = async ({ directory }) => ({
  "tool.execute.after": async (input, output) => {
    const filePath = input.args?.filePath;
    if (!filePath) return;
    const r = spawnSync("node", [join(directory, "${script(".opencode")}"), "--format", "text"], {
      input: JSON.stringify({ cwd: directory, tool_input: { file_path: filePath } }),
      encoding: "utf-8",
    });
    if (r.stdout) output.output += \`\\n\\n\${r.stdout}\`;
  },
});
`],
  },
  kiro: {
    skills: ".kiro/skills",
    agent: (a) => [
      `.kiro/agents/${a.name}.md`,
      frontmatter({
        name: a.name,
        description: a.description,
        tools: ["read", ...(shell(a) ? ["shell"] : []), ...new Set(mcp(a.tools).map((t) => `@${t.split("__")[1]}`))],
      }, a.body),
    ],
    hookDir: ".kiro",
    hookConfig: [".kiro/hooks/kb-kit.json", {
      version: "v1",
      hooks: [{ name: "kb-kit-validate", trigger: "PostToolUse", action: { type: "command", command: `node ${script(".kiro")} --format text` } }],
    }],
  },
};

// ── Install ──────────────────────────────────────────────────────────────────

const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {});

// Drops any earlier kb-kit entry under `event`, then appends this one.
export function mergeHook(config, event, entry, defaults = {}) {
  const out = { ...defaults, ...config, hooks: { ...config.hooks } };
  const kept = (out.hooks[event] ?? []).filter((e) => !JSON.stringify(e).includes(MARK));
  out.hooks[event] = [...kept, entry];
  return out;
}

export function install(name, project, { dryRun = false } = {}) {
  const t = TARGETS[name];
  if (!t) throw new Error(`unknown target "${name}" (known: ${Object.keys(TARGETS).join(", ")})`);
  const written = [];
  const put = (rel, content) => {
    written.push(rel);
    if (dryRun) return;
    mkdirSync(dirname(join(project, rel)), { recursive: true });
    writeFileSync(join(project, rel), content);
  };

  for (const skill of readdirSync(join(ROOT, "skills"))) {
    if (skill.startsWith(".")) continue;
    const rel = join(t.skills, skill);
    written.push(`${rel}/`);
    if (dryRun) continue;
    rmSync(join(project, rel), { recursive: true, force: true });
    cpSync(join(ROOT, "skills", skill), join(project, rel), { recursive: true, filter: (p) => !p.endsWith(".DS_Store") });
  }
  for (const f of readdirSync(join(ROOT, "agents")).filter((f) => f.endsWith(".md"))) {
    put(...t.agent(parseAgent(readFileSync(join(ROOT, "agents", f), "utf8"))));
  }

  put(script(t.hookDir), readFileSync(HOOK, "utf8"));
  if (t.hookConfig) put(t.hookConfig[0], `${JSON.stringify(t.hookConfig[1], null, 2)}\n`);
  if (t.hookPlugin) put(...t.hookPlugin);
  if (t.hookMerge) {
    const [rel, event, entry, defaults] = t.hookMerge;
    put(rel, `${JSON.stringify(mergeHook(readJson(join(project, rel)), event, entry, defaults), null, 2)}\n`);
  }
  return written;
}

// ── Self-test ────────────────────────────────────────────────────────────────

function selfTest() {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const plugin = JSON.parse(readFileSync(join(ROOT, ".claude-plugin", "plugin.json"), "utf8"));
  assert.equal(pkg.version, plugin.version, "package.json and plugin.json versions match");

  const a = parseAgent("---\nname: x\ndescription: >-\n  Reads one\n  thing.\ntools: Read, Bash, mcp__srv__search\n---\n\nBody.\n");
  assert.deepEqual(a, { name: "x", description: "Reads one thing.", tools: ["Read", "Bash", "mcp__srv__search"], body: "Body." });
  assert.match(TARGETS.copilot.agent(a)[1], /tools: \["Read","Bash","srv\/search"\]/);
  assert.match(TARGETS.kiro.agent(a)[1], /tools: \["read","shell","@srv"\]/);

  const merged = mergeHook(mergeHook({ hooks: { E: [{ command: "theirs" }] } }, "E", { command: `node ${MARK}` }), "E", { command: `node ${MARK} v2` });
  assert.deepEqual(merged.hooks.E.map((e) => e.command), ["theirs", `node ${MARK} v2`], "merge keeps foreign entries and replaces ours");

  // A stub workspace: the hook finds the single-package guard and a tsx that echoes its arguments.
  const project = mkdtempSync(join(tmpdir(), "kb-kit-test-"));
  try {
    mkdirSync(join(project, "node_modules/.bin"), { recursive: true });
    writeFileSync(join(project, "node_modules/.bin/tsx"), '#!/bin/sh\necho "stub guard:" "$@"\n');
    chmodSync(join(project, "node_modules/.bin/tsx"), 0o755);
    mkdirSync(join(project, "scripts/mcp"), { recursive: true });
    writeFileSync(join(project, "scripts/mcp/validate-file.ts"), "");
    mkdirSync(join(project, ".gemini"));
    writeFileSync(join(project, ".gemini/settings.json"), JSON.stringify({ theme: "kept" }));

    const adr = "source/initiatives/demo/decisions/ADR-D-0001-x.md";
    const payloads = {
      codex: { cwd: project, tool_input: { command: `*** Begin Patch\n*** Update File: ${adr}\n*** End Patch` } },
      copilot: { cwd: project, toolName: "edit", toolArgs: JSON.stringify({ path: adr }) },
      cursor: { cwd: project, tool_input: { file_path: adr } },
      gemini: { hook_event_name: "AfterTool", tool_input: { file_path: adr } },
      kiro: { tool_input: { path: adr } },
    };
    for (const name of Object.keys(TARGETS)) {
      install(name, project);
      install(name, project); // Twice: the second run must not duplicate anything.
      assert.ok(existsSync(join(project, TARGETS[name].skills, "maintain-source/SKILL.md")), `${name}: skills`);
      assert.ok(existsSync(join(project, TARGETS[name].agent(a)[0].replace("/x.", "/corpus-claim-auditor."))), `${name}: agents`);
      if (!payloads[name]) continue;
      const config = readJson(join(project, (TARGETS[name].hookConfig ?? TARGETS[name].hookMerge)[0]));
      const commands = JSON.stringify(config).match(/node [^"]+/g);
      assert.equal(commands.length, name === "copilot" ? 2 : 1, `${name}: one hook entry`);
      const r = spawnSync(commands[0], { shell: true, cwd: project, input: JSON.stringify(payloads[name]), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: "", GEMINI_PROJECT_DIR: name === "gemini" ? project : "" } });
      assert.match(r.stdout, /stub guard:.*ADR-D-0001-x\.md/, `${name}: the wired hook reaches the guard`);
    }
    assert.equal(readJson(join(project, ".gemini/settings.json")).theme, "kept", "gemini settings keep other keys");
    assert.match(readFileSync(join(project, ".codex/agents/corpus-claim-auditor.toml"), "utf8"), /^developer_instructions = '''\n/m);

    const out = { output: "edited" };
    return import(pathToFileURL(join(project, ".opencode/plugins/kb-kit.js")).href)
      .then((m) => m.KbKitValidate({ directory: project }))
      .then((h) => h["tool.execute.after"]({ tool: "edit", args: { filePath: join(project, adr) } }, out))
      .then(() => {
        assert.match(out.output, /stub guard:.*ADR-D-0001-x\.md/, "opencode: the plugin reaches the guard");
        console.log("self-test passed");
      })
      .finally(() => rmSync(project, { recursive: true, force: true }));
  } catch (e) {
    rmSync(project, { recursive: true, force: true });
    throw e;
  }
}

// ── CLI ──────────────────────────────────────────────────────────────────────

function main(argv) {
  const opt = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  if (argv.includes("--self-test")) return selfTest();
  if (argv[0] === "targets") {
    for (const [name, t] of Object.entries(TARGETS)) console.log(`${name.padEnd(9)} skills in ${t.skills}, agents and hook under ${t.hookDir}`);
    return;
  }
  if (argv[0] !== "install" || !opt("--target")) {
    console.error("usage: kb-kit install --target <harness>[,<harness>...] [--dir <project>] [--dry-run]\n       kb-kit targets\n\nClaude Code: install the plugin instead (claude plugin install kb-kit@kb-kit).");
    process.exitCode = 2;
    return;
  }
  const project = resolve(opt("--dir") ?? ".");
  const dryRun = argv.includes("--dry-run");
  for (const name of opt("--target").split(",").map((n) => n.trim())) {
    const written = install(name, project, { dryRun });
    console.log(`\n== ${name} → ${project}${dryRun ? " (dry run)" : ""}`);
    for (const p of written) console.log(`   ${p}`);
    if (TARGETS[name].note) console.log(`   ${TARGETS[name].note}`);
  }
}

await main(process.argv.slice(2));
