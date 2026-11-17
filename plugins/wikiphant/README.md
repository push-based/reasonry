# Wikiphant

The Wikiphant plugin packages the procedures that run a Wikiphant knowledge base: 6 skills, with the
briefs they hand to subagents. Claude Code installs Wikiphant as a plugin, and the plugin starts the
Wikiphant Keeper server itself. Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, and Kiro
install it with the `wikiphant` command, which copies the skills and registers the server in each
harness's own file.

The plugin works with Wikiphant engine major version 4. The plugin starts the server with
`npx -y @wikiphant/cli@3 serve`, and npx prefers a matching engine the project already installed.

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

The `wikiphant-skills install` command writes project files for one or more harnesses. Run it from a
clone of this repository, and replace `PROJECT_DIR` with the knowledge-base workspace:

```bash
node plugins/wikiphant/bin/wikiphant-skills.mjs install --target codex,copilot --dir PROJECT_DIR
```

After the package is on npm, the same command runs without a clone:

```bash
npx @push-based/wikiphant install --target codex --dir PROJECT_DIR
```

If the folder has no `wikiphant.config.json`, the command starts a workspace there with `wikiphant
init`. To preview the files without writing them, add `--dry-run`. To update an installation, run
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

The self-test (`node bin/wikiphant-skills.mjs --self-test`) installs every target twice into a
temporary workspace and checks that the skills are there, that the server is registered once, and
that other entries in shared files survive. It also checks that `.mcp.json` starts the engine major
version the installer names.

## Briefs

A skill that needs a focused read-only reader keeps its instructions in `references/brief-*.md`.
The skill starts a subagent with the brief; in a harness without subagents, it follows the brief
itself. Read-only behavior rests on the brief's text.

## Release a change

For the release steps, see [Release the engine and the plugin](../../CONTRIBUTING.md#release-the-engine-and-the-plugin) in
`CONTRIBUTING.md`.
