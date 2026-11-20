# Wikiphant

The Wikiphant plugin packages the procedures that run a Wikiphant knowledge base: 6 skills, with the
briefs they hand to subagents. Claude Code installs Wikiphant as a plugin, and the plugin starts the
Wikiphant Keeper server itself. Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, and Kiro
install it with the `wikiphant-skills` command, which copies the skills and registers the server in each
harness's own file.

The plugin works with Wikiphant engine major version 2. The plugin starts the server with `npx -y
@push-based/wikiphant@2 serve`, and npx prefers a matching engine the project already installed.

## Install for Claude Code

To install Wikiphant for one project, add the marketplace and install the plugin with project scope.
The second command writes `enabledPlugins` to the project's `.claude/settings.json` file:

```bash
claude plugin marketplace add push-based/wikiphant
```

```bash
claude plugin install wikiphant@wikiphant --scope project
```

Skills run as `/wikiphant:SKILL_NAME`, such as `/wikiphant:maintain-source`.

## Install for other harnesses

The `wikiphant-skills install` command writes project files for one or more harnesses. Replace
`PROJECT_DIR` with the folder where the harness starts: the knowledge-base workspace, or the
repository that holds the workspace as its `wikiphant` folder:

```bash
npx -y @push-based/wikiphant-skills install --target codex,copilot --dir PROJECT_DIR
```

If neither the folder nor its `wikiphant` folder has a `wikiphant.config.json`, the command starts
a workspace in the folder with `wikiphant init`. To preview the files without writing them, add `--dry-run`. To update an installation, run
the command again: it replaces the skills and the `wikiphant-keeper` server entry it wrote earlier
and keeps every other entry in a shared file.

The following table shows where each target puts the skills and the server registration:

| Target | Skills | Server registration |
| --- | --- | --- |
| `codex` | `.agents/skills/` | `[mcp_servers.wikiphant-keeper]` in `.codex/config.toml`. Codex reads it in trusted projects only |
| `copilot` | `.agents/skills/` | `servers` in `.vscode/mcp.json` |
| `cursor` | `.agents/skills/` | `mcpServers` in `.cursor/mcp.json` |
| `gemini` | `.agents/skills/` | `mcpServers` in `.gemini/settings.json` |
| `opencode` | `.agents/skills/` | `mcp` in `opencode.json` |
| `kiro` | `.kiro/skills/` | `mcpServers` in `.kiro/settings/mcp.json` |

## Briefs

A skill that needs a focused read-only reader keeps its instructions in `references/brief-*.md`.
The skill starts a subagent with the brief; in a harness without subagents, it follows the brief
itself. Read-only behavior rests on the brief's text.
