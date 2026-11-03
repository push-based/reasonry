# kb-kit

kb-kit packages the procedures that run a docs-mcp knowledge base: 13 skills, 9 read-only corpus
audit agents, and a hook that validates each corpus file after an agent edits it. Claude Code
installs kb-kit as a plugin. Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, and Kiro install
it with the `kb-kit` command, which writes the same skills, agents, and hook in each harness's own
format.

The agents call the docs-mcp server's tools under the server name `docs-mcp-internal`. Register
that server in each harness you use. For the server setup, see the
[kb-template README](https://github.com/push-based/kb-template#readme).

## Install for Claude Code

To install kb-kit for one project, add the marketplace and install the plugin with project scope.
The second command writes `enabledPlugins` to the project's `.claude/settings.json` file:

```bash
claude plugin marketplace add push-based/kb-kit
```

```bash
claude plugin install kb-kit@kb-kit --scope project
```

Skills run as `/kb-kit:maintain-source`, and agents register as `kb-kit:corpus-claim-auditor`.

## Move a workspace off its own copies

A workspace that keeps its own copies of these skills, agents, or the hook in `.claude/` loads
both: every skill loads twice, a project agent overrides the plugin agent of the same name, and
every edit is validated twice. After you install kb-kit, delete the copies from `.claude/skills/`,
`.claude/agents/`, and `.claude/hooks/`, and remove the `PostToolUse` entry for
`validate-edited-file.mjs` from `.claude/settings.local.json`.

Skill commands change from `/maintain-source` to `/kb-kit:maintain-source`, so a scheduled task
that types a slash command must use the new name. A skill that asks for an agent by its bare name,
such as `corpus-claim-auditor`, still reaches the plugin agent.

## Install for other harnesses

The `kb-kit install` command writes project files for one or more harnesses. Run it from a clone
of this repository, and replace `PROJECT_DIR` with the knowledge-base workspace:

```bash
node plugins/kb-kit/bin/kb-kit.mjs install --target codex,copilot --dir PROJECT_DIR
```

After the package is on npm, the same command runs without a clone:

```bash
npx @push-based/kb-kit install --target codex --dir PROJECT_DIR
```

To preview the files without writing them, add `--dry-run`. To update an installation, run the
command again. It replaces the skills, agents, and hook entry that it wrote earlier and keeps every
other entry in a shared configuration file. Hook commands use paths relative to the workspace root,
so start the harness from that folder.

The following table shows where each target puts the components and which parts no harness run
has confirmed:

| Target | Skills | Agents | Hook | Not confirmed in the harness |
| --- | --- | --- | --- | --- |
| `codex` | `.agents/skills/` | `.codex/agents/*.toml` with `developer_instructions` and no tool list | `PostToolUse` in `.codex/hooks.json`. The hook reads paths from the `apply_patch` text. | Loading the agents and the hook. Trust the hook in `/hooks` before it runs. |
| `copilot` | `.agents/skills/` | `.github/agents/*.agent.md` with tools mapped to Copilot names (`docs-mcp-internal/search`) | `postToolUse` in `.github/hooks/kb-kit.json`, output as `additionalContext` | The path key in edit arguments. The hook accepts `path`, `file_path`, and `filePath`. |
| `cursor` | `.agents/skills/` | `.cursor/agents/*.md`, with `readonly: true` unless the agent needs a shell | `postToolUse` in `.cursor/hooks.json`, output as `additional_context` | Whether the context reaches the model. A forum report says it doesn't in Cursor 3.1.15. |
| `gemini` | `.agents/skills/` | `.gemini/agents/*.md` without a tool list, so the agent inherits every tool | `AfterTool` on `write_file\|replace` in `.gemini/settings.json` | Whether your Gemini CLI version needs hooks turned on first |
| `opencode` | `.agents/skills/` | `.opencode/agents/*.md` with `mode: subagent` and edits denied | Plugin `.opencode/plugins/kb-kit.js` on `tool.execute.after` | The `args.filePath` field, and whether appended output reaches the model |
| `kiro` | `.kiro/skills/` | `.kiro/agents/*.md` with the tools `read`, `shell`, and `@docs-mcp-internal` | `PostToolUse` in `.kiro/hooks/kb-kit.json`, output as plain text | The tool names and the hook's path key |

The self-test (`node bin/kb-kit.mjs --self-test`) installs every target twice into a temporary
workspace. It then runs each wired hook command with that harness's documented payload and checks
that the hook reaches the validator. No harness other than Claude Code has loaded these files yet.

Codex, Gemini CLI, and Cursor have no tool list in their agent format, or the installer omits it.
In those harnesses, the read-only behavior of the agents rests on their instructions.

## Install skills only

The `skills` CLI from vercel-labs installs the 13 skills into most harnesses, without agents or the
hook. Point it at the plugin folder:

```bash
npx skills add https://github.com/push-based/kb-kit/tree/main/plugins/kb-kit
```

## Release a change

For the release steps, see [Release a change](../../CONTRIBUTING.md#release-a-change) in
`CONTRIBUTING.md`.
