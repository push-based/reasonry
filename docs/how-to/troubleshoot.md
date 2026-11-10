# Troubleshoot kb-kit

This guide lists the problems that people meet when they install kb-kit, migrate a knowledge base,
and run the skills, with the cause and the fix for each.

## npx ends with a 404 error for @docs-mcp/cli

npx can't fetch the engine before the first release of `@docs-mcp/cli` on npm, and the folder has
no engine of its own. Link the engine from a clone of the kb-kit repository: see
[Make the engine available](install-kb-kit.md#make-the-engine-available).

## The docs-mcp server doesn't start

The harness shows the server as failed, or the agent has no `docs-mcp` tools. To see the reason,
load the configuration from a terminal in the same folder. The command prints the configuration,
or the error that stops the server:

```bash
npx -y @docs-mcp/cli@3 compile
```

The error names one of these causes:

- **No `docs-mcp.config.json` in the folder.** The server reads the workspace in the folder where
  the harness starts. Start the harness in the knowledge base's root, not in a subfolder or a
  parent folder. If the folder isn't a knowledge base yet, run `npx -y @docs-mcp/cli@3 init`.
- **The workspace uses an earlier configuration version.** The error tells you to run
  `docs-mcp migrate`. See [Migrate a knowledge base to docs-mcp 3](migrate-a-knowledge-base.md).
- **The workspace uses a later configuration version.** The engine is behind the workspace. See
  [Update kb-kit](install-kb-kit.md#update-kb-kit).
- **An unknown or missing field.** The error names the file and the field path. Fix the field in
  `docs-mcp.config.json` or in the initiative's `initiative.json` file. The engine supplies no
  default values, so every field in the preset must be there.

After the fix, restart the server in your harness.

## The skills don't appear

If `/kb-kit:` offers no skills in Claude Code, the plugin isn't enabled for the folder. Install it
with project scope in the knowledge base's folder, and start Claude Code again: see
[Install the plugin in Claude Code](install-kb-kit.md#install-the-plugin-in-claude-code).

In another harness, run `kb-kit install` again for that harness, and check that the harness reads
the skills folder that the command wrote.

## An earlier skill runs in place of the kb-kit skill

A knowledge base from before kb-kit can carry skills in `.claude/skills/` with the same names,
such as `maintain-source`. Your user-level skills folder and skills synced from your Claude
account can hold them too. The agent then follows the earlier procedure, which names tools and
statuses that the engine no longer has.

Delete the earlier skills, and run the kb-kit skill by its full name, such as
`/kb-kit:maintain-source`.

## A commit fails in the pre-commit hook after a migration

The hook still runs the engine that the knowledge base used before the migration, and that engine
rejects the migrated documents. Point the hook at the current engine: see
[Add a pre-commit hook](check-a-knowledge-base.md#add-a-pre-commit-hook). Then remove the earlier
engine: see [Clean up after the migration](migrate-a-knowledge-base.md#clean-up-after-the-migration).

## The check fails because the graph is stale

Git tracks `graph.json`, and the file no longer matches the documents. Rebuild the graph and
commit the result, or stop tracking the file: see
[Keep the graph current](check-a-knowledge-base.md#keep-the-graph-current).

## The check warns about stale wiki pages

A `wiki_page_stale` warning means that a source changed after the page was generated. A
`wiki_source_drift` warning means that a page cites a source that was superseded or rejected. Both
are expected after a migration and after any change to a source. To update the pages, see
[Refresh stale pages](maintain-the-wiki.md#refresh-stale-pages).

## A change to the engine doesn't show

An engine that you linked from a clone runs from the clone's `dist/` folders. After you pull or
edit the clone, build it with `pnpm install` or `pnpm build`, and then restart the `docs-mcp`
server in your harness.

## A skill asks for permission to read files outside the knowledge base

The skills keep the instructions for their read-only subagents, the briefs, in the plugin's
folder, which is outside the knowledge base. In an interactive session, approve the read.

A headless run can't ask. For a headless run in Claude Code, load the plugin from a clone and
give the run access to the plugin's folder. Replace `KB_KIT_DIR` with the path of the clone, and
`PROMPT` with your prompt:

```bash
claude -p "PROMPT" --plugin-dir KB_KIT_DIR/plugins/kb-kit --add-dir KB_KIT_DIR/plugins/kb-kit
```

## The agent doesn't follow the workspace's rules

The workspace's rules are in its `AGENTS.md` file, and not every harness loads that file without
a setting:

- Claude Code reads `CLAUDE.md`. The preset's `CLAUDE.md` file imports `AGENTS.md`, so keep both
  files.
- Gemini CLI reads `AGENTS.md` only when its `context.fileName` setting lists the file.
- GitHub Copilot in VS Code reads `AGENTS.md` only with the `chat.useAgentsMdFile` setting turned
  on.

## A consumer's agent connects and finds nothing

The external server reads the workspace in its working directory. A registration that starts the
server in the consumer's folder and passes `--config` serves an empty knowledge base. Change the
registration so that it starts the server in the knowledge base's folder: see
[Register the external server](connect-a-consumer-repository.md#register-the-external-server).
