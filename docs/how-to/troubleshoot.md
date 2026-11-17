# Troubleshoot Wikiphant

This guide lists the problems that people meet when they install Wikiphant, migrate a knowledge base,
and run the skills. Each section gives the cause and the fix.

## npx ends with a 404 error for @wikiphant/cli

Before the first release of `@wikiphant/cli` on npm, npx can't fetch the engine. The error appears
in a folder that has no engine of its own. Link the engine from a clone of the Wikiphant repository:
see [Make the engine available](install-wikiphant.md#make-the-engine-available).

## The Wikiphant Keeper server doesn't start

Your AI coding tool shows the `wikiphant-keeper` server as failed, or the agent has no `wikiphant-keeper` tools. To
see the reason, open a terminal in the folder where you start the tool, and run this command. It
prints the configuration, or the error that stops the server:

```bash
npx -y @wikiphant/cli@4 compile
```

Find your error among these:

- **No configuration file.** The engine reads the knowledge base in the folder where your AI
  coding tool starts, and that folder has no `wikiphant.config.json` file:

  ```text
  wikiphant: No wikiphant.config.json in /path/to/team-kb/source. A workspace starts as a copy of the preset in @wikiphant/core/examples/default.
  ```

  Start the tool in the knowledge base's root folder, not in a subfolder or a parent folder. If
  the folder isn't a knowledge base yet, run `npx -y @wikiphant/cli@4 init`.

- **An earlier configuration version.** The knowledge base was created for an earlier engine:

  ```text
  wikiphant: /path/to/team-kb/wikiphant.config.json: the workspace uses configuration version 0 (no version field), and this engine reads version 1. Run `wikiphant migrate` to upgrade the workspace.
  ```

  Migrate the knowledge base: see
  [Migrate a knowledge base to Wikiphant engine 4](migrate-a-knowledge-base.md).

- **A later configuration version.** The engine is older than the knowledge base's configuration:

  ```text
  wikiphant: /path/to/team-kb/wikiphant.config.json: the workspace uses configuration version 2, and this engine reads version 1. Upgrade wikiphant.
  ```

  Update the engine: see [Update Wikiphant](install-wikiphant.md#update-wikiphant).

- **An unknown or missing field.** The error names each field and what is wrong with it:

  ```text
  wikiphant: /path/to/team-kb/wikiphant.config.json is invalid:
    roots.wiki: Invalid input: expected string, received undefined
    extra: Unrecognized key: "extra"
  ```

  Fix the fields in the `wikiphant.config.json` file. The engine has no default values, so a
  missing field is an error. If the file isn't valid JSON, the error says `not valid JSON`.

After the fix, restart the server in your AI coding tool.

A mistake in an initiative's `initiative.json` file doesn't stop the server. The check reports it:
see [Check a knowledge base](check-a-knowledge-base.md).

## The skills don't appear

If `/wikiphant:` offers no skills in Claude Code, the plugin isn't turned on for the folder. Install
the plugin with project scope in the knowledge base's folder, and start Claude Code again: see
[Install the plugin in Claude Code](install-wikiphant.md#install-the-plugin-in-claude-code).

In another AI coding tool, run `wikiphant-skills install` again for that tool, and check that the tool reads
the skills folder that the command wrote: see
[Use Wikiphant in another harness](use-wikiphant-in-another-harness.md).

## An earlier skill runs in place of the Wikiphant skill

The agent follows a procedure that names tools and statuses that the engine doesn't have. The cause
is a skill from before Wikiphant that has the same name as a Wikiphant skill, such as `maintain-source`.
A knowledge base from before Wikiphant can carry such skills in `.claude/skills/`. Your user-level
skills folder and the skills synced from your Claude account can hold them too.

Delete the earlier skills, and run the Wikiphant skill by its full name, such as
`/wikiphant:maintain-source`.

## A commit fails in the pre-commit hook after a migration

The hook still runs the engine that the knowledge base used before the migration, and that engine
rejects the migrated documents. Point the hook at the current engine: see
[Add a pre-commit hook](check-a-knowledge-base.md#add-a-pre-commit-hook). Then remove the earlier
engine: see [Clean up after the migration](migrate-a-knowledge-base.md#clean-up-after-the-migration).

## The check fails because the graph is stale

Git tracks the `graph.json` file, and the file no longer matches the documents. The check ends
with `FAILED`, and its output lists the files that changed:

```text
  [FAIL] graph       tracked, stale: 1 file(s) changed since it was built

graph errors:
  - graph.json is tracked by git but no longer matches the corpus — run `wikiphant graph build` and commit the result
  - changed: wiki/rules/fares.md
```

Rebuild the graph and commit the result, or stop tracking the file: see
[Keep the graph current](check-a-knowledge-base.md#keep-the-graph-current).

## The check warns about stale wiki pages

The check counts these warnings in its `xrefs` line, and doesn't list them:

```text
  [warn] xrefs       0 error(s), 3 warning(s)
```

To list the warnings, validate that area:

```bash
npx -y @wikiphant/cli@4 validate --target=xrefs
```

The report names each page and the reason. The following lines come from a report on a test
knowledge base. The excerpt is shortened:

```text
- **wiki/rules/fares.md**: ⚠️ DEC-VT-0002 changed after this page was generated (2026-11-16T14:40:07.000Z) — refresh the page
- **wiki/rules/fares.md**: ⚠️ sources cites superseded DEC-VT-0004 (superseded by DEC-VT-0005) — refresh or re-source this wiki page
```

The first line means that a source changed after the agent wrote the page. The second line means
that the page cites a source that was superseded or rejected. The reference calls these warnings
`wiki_page_stale` and `wiki_source_drift`. Both are expected after any change to a source. To
update the pages, see [Refresh stale pages](maintain-the-wiki.md#refresh-stale-pages).

If the first warning names every page after a migration, with the time of the migration commit,
that commit's hash is missing from the `.git-blame-ignore-revs` file. Add the hash: see the last
step of [Migrate from the command line](migrate-a-knowledge-base.md#migrate-from-the-command-line).

## A change to the engine doesn't show

An engine that you linked from a clone runs from the build in the clone's `dist/` folders. After
you pull or edit the clone, build it with `pnpm install` or `pnpm build`, and then restart the
`wikiphant-keeper` server in your AI coding tool.

## A skill asks for permission to read files outside the knowledge base

Approve the read. A skill starts read-only agents, and it keeps their instructions in the plugin's
folder, which is outside the knowledge base.

A headless run can't ask. Give the run access to the plugin's folder with the `--add-dir` flag:
see [Run skills on a schedule](run-skills-on-a-schedule.md).

## The agent doesn't follow the knowledge base's rules

The rules for agents are in the knowledge base's `AGENTS.md` file, and some AI coding tools load
that file only with a setting:

- Claude Code reads `CLAUDE.md`. The `CLAUDE.md` file that `wikiphant init` writes imports
  `AGENTS.md`, so keep both files.
- Gemini CLI reads `AGENTS.md` only when its `context.fileName` setting lists the file.
- GitHub Copilot in VS Code reads `AGENTS.md` only with the `chat.useAgentsMdFile` setting turned
  on.

## A consumer's agent connects and finds nothing

An agent in another repository connects to the knowledge base's Reader server and finds no
documents. The Reader server reads the knowledge base in the folder where the server starts. A
registration that starts the server in the other repository's folder and passes `--config` serves
an empty knowledge base, with no error. Change the registration so that it starts the server in
the knowledge base's folder: see
[Register the Reader server](connect-a-consumer-repository.md#register-the-reader-server).
