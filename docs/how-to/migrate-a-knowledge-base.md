# Migrate a knowledge base from docs-mcp

docs-mcp is the earlier name of the Wikiphant engine. A knowledge base that docs-mcp read has a
configuration file, type names, and document IDs that differ from the ones that Wikiphant reads. A
knowledge base from before docs-mcp 3 also differs in the folder layout, the statuses, and the wiki
format. The `wikiphant migrate` command rewrites a knowledge base from any docs-mcp version to
match, and keeps its documents. The `migrate-initiative` skill runs the command with you.

A knowledge base that you created with Wikiphant needs no migration.

Migrate when one of these applies:

- The engine refuses the knowledge base, and its error names `wikiphant migrate`:

  ```text
  wikiphant: /path/to/team-kb holds docs-mcp.config.json, the configuration of an earlier engine. Run `wikiphant migrate` to upgrade the workspace.
  ```

- The knowledge base carries its own copy of an engine, or skills from before Wikiphant.
- You want to move one initiative from an earlier knowledge base into a current one.

## What the migration changes

The following table lists what the migration changes in a knowledge base that docs-mcp 3 read:

| What | docs-mcp 3 | Wikiphant |
| --- | --- | --- |
| Configuration file | `docs-mcp.config.json` | `wikiphant.config.json`, with `version: 2` |
| Decision type | `adr`, label ADR, IDs such as `ADR-VT-0001` | `decision`, label Decision, IDs such as `DEC-VT-0001` |
| Open question type | `rfc`, label RFC, IDs such as `RFC-VT-0001`, folder `proposals/` | `question`, label Question, IDs such as `Q-VT-0001`, folder `questions/` |
| Engine command | `npx -y @docs-mcp/cli@3 COMMAND` | `npx -y @push-based/wikiphant@1 COMMAND` |

The evidence type keeps its name and its IDs, such as `EVID-VT-0001`. The statuses don't change.

For each document whose ID changes, the migration renames the file, and writes the ID that
replaces it in every Markdown file and `initiative.json` file that names the earlier one. The
`id-renames.md` file in the knowledge base's folder lists each earlier ID with its replacement, so
that you can find a document from a reference that someone wrote before the migration. If you
changed a type's label, ID start, or folder in the configuration, the migration keeps your value.

## Before you begin

Prepare the knowledge base and your machine:

- Install the plugin: see [Install Wikiphant](install-wikiphant.md).
- Commit or stash your work, so that the knowledge base's git checkout has no uncommitted changes.
  The migration changes the files in place, and git is the only way to undo it.
- Optional: Create a branch for the migration, so that you can review the result as a pull
  request.

## Migrate with the skill

We recommend the skill, because the agent explains each question and checks the result. If the
engine refuses the knowledge base, your AI coding tool shows the `wikiphant-keeper` server as
failed. The skill works without the server until the migration is done.

1. In the knowledge base's folder, start your AI coding tool and run the skill:

   ```text
   /wikiphant:migrate-initiative
   ```

2. Read the plan. The agent lists the changes for each step of the migration, with every file that
   the migration deletes or moves. Nothing is written yet. The plan follows the report of the
   `wikiphant migrate` command: for an excerpt, see step 1 of
   [Migrate from the command line](#migrate-from-the-command-line).
3. Answer the questions. The command can't settle some changes without you, and the agent gives a
   recommendation with each one. Questions that change a document's status come first, one at a
   time. Expect questions about files that you customized, changelogs, statuses that no longer
   exist, a folder with no ID prefix, and each initiative's `domain`.
4. Approve the plan. The agent applies the migration, and shows the result of `wikiphant check`.
5. Go through the check result with the agent. Agree on a fix for each error that the migration
   caused, so that the fixes go into the same commit as the migration.
6. Look at the two commits that the agent makes. The first commit holds the migration, with your
   answers in the commit message. The second commit adds the first commit's hash to the
   `.git-blame-ignore-revs` file, so that the engine doesn't count the migration as the last change
   to each document.
7. Restart the `wikiphant-keeper` server in your AI coding tool. The server then reads the migrated
   knowledge base, and the other skills work.

For the full list of questions and the answers that the engine accepts, see the
[`migrate-initiative` skill](../../plugins/wikiphant/skills/migrate-initiative/SKILL.md).

## Migrate from the command line

To run the migration without an agent, use the `wikiphant migrate` command in the knowledge base's
folder:

1. Run the dry run. The command writes nothing, and exits with code `3` while questions remain:

   ```bash
   npx -y @push-based/wikiphant@1 migrate .
   ```

   The report has one block for each step of the migration. A line that starts with `write`,
   `move`, or `delete` is a planned change, and a line that starts with `ask` is a question. The
   following excerpt comes from a run on Wikiphant's test knowledge base in a layout from before
   docs-mcp 3. The excerpt is shortened. A question about a document names the ID that the document
   has when the step runs, which is the earlier ID:

   ```text
   Planned (dry run, nothing written; pass --execute to apply):

   config-file-name: Name the workspace configuration wikiphant.config.json
     move   docs-mcp.config.json -> wikiphant.config.json: renamed: the engine reads wikiphant.config.json

   status-sets: Give each built-in type its own statuses and move documents onto them
     write  source/initiatives/test-initiative/proposals/RFC-VT-0003-should-ticket-validators-move-onto-the-trams.md: status draft → open
     ask    ADR-VT-0008: ADR-VT-0008 was blocked. A decision that waits on a condition is accepted, with the condition in its body. Answer "accept" once the body states the condition, or "draft" to keep the decision unsettled.

   workspace-files: Lay out the workspace's own files as the preset does
     delete wiki/README.md: removed the README a workspace template shipped; the root README describes the layers

   initiative-domain: Name the work each initiative governs
     ask    test-initiative: Which work needs the "test-initiative" knowledge base? Answer with one phrase, such as "planning the tram network".

   plain-type-names: Name the document types decision and question
     write  wikiphant.config.json: renamed the adr and rfc types to decision and question, and set version 2
     move   source/initiatives/test-initiative/proposals/RFC-VT-0003-should-ticket-validators-move-onto-the-trams.md -> source/initiatives/test-initiative/questions/Q-VT-0003-should-ticket-validators-move-onto-the-trams.md: renamed with the document's ID or its type's folder
     write  id-renames.md: listed 11 renamed ID(s)

   6 question(s) need a human decision. Record each answer in a JSON file, { "<step>": { "<key>": "<answer>" } }, and pass it with --answers. Until then those items stay unchanged.
   ```

2. Write your answers to a JSON file outside the knowledge base. The outer key is the step's ID,
   and the inner key is the text between `ask` and the colon. The following lines come from the
   answers file for the same knowledge base, and answer the two questions in the excerpt:

   ```json
   {
     "status-sets": {
       "ADR-VT-0008": "accept"
     },
     "initiative-domain": {
       "test-initiative": "Planning, running, and funding the Veltmark tram network: routes, fleet, depots, fares, timetables, and accessibility."
     }
   }
   ```

3. Run the dry run again with the answers, until the command exits with code `0`. Replace
   `ANSWERS_FILE` with the path of your file:

   ```bash
   npx -y @push-based/wikiphant@1 migrate . --answers ANSWERS_FILE
   ```

4. Apply the migration:

   ```bash
   npx -y @push-based/wikiphant@1 migrate . --execute --answers ANSWERS_FILE
   ```

5. Run the dry run one more time with the same answers. The command reports that nothing is left:

   ```text
   The workspace is up to date. Nothing to migrate.
   ```

   If the command still plans a change, stop and look at that step before you run `--execute`
   again.
6. Rebuild the graph:

   ```bash
   npx -y @push-based/wikiphant@1 graph build
   ```

7. Check the knowledge base, and fix the errors that the migration caused:

   ```bash
   npx -y @push-based/wikiphant@1 check
   ```

8. Commit the migration as a separate commit. Put the content of the answers file in the commit
   message, so that a later migration can reuse the answers.
9. Add the commit's hash to the `.git-blame-ignore-revs` file, and commit that file. The engine
   then doesn't count the migration as the last change to each document:

   ```bash
   git rev-parse HEAD >> .git-blame-ignore-revs
   ```

## Move one initiative into a current knowledge base

The migration works file by file, so you can migrate an initiative from an earlier knowledge base
inside a current one:

1. Check that no initiative in the current knowledge base uses the same folder name or the same ID
   prefix. If one does, choose another name or prefix first.
2. Copy the initiative's folder into `source/initiatives/` of the current knowledge base.
3. Commit the copy as it is, as a separate commit. Don't list this commit in
   `.git-blame-ignore-revs`: the commit records when the documents arrived.
4. Run the migration from the root of the current knowledge base, with the skill or from the
   command line.

## Clean up after the migration

The migration changes the documents and the configuration. It doesn't remove the tooling that an
earlier knowledge base carried, and it doesn't rewrite prose. Go through this list after the
migration commit:

- **Embedded engine.** A knowledge base that was created from a template can hold its own copy of
  the engine, such as a `packages/` folder, engine scripts in `scripts/`, and a `visualization/`
  folder. Delete the copy, and delete the `package.json` scripts that call it. Wikiphant starts the
  engine itself.
- **Earlier skills and agents.** Delete the skills and agents that the knowledge base carried in
  `.claude/skills/` and `.claude/agents/`. The Wikiphant skills replace them, and an earlier skill
  that shares a name with a Wikiphant skill, such as `maintain-source`, can load in place of the
  Wikiphant one.
- **Pre-commit hook and CI.** A hook or a CI job that runs the earlier engine rejects the migrated
  documents. Replace each `@docs-mcp/cli@3` with `@push-based/wikiphant@1`: see
  [Add a pre-commit hook](check-a-knowledge-base.md#add-a-pre-commit-hook).
- **Tool permissions.** In Claude Code, the plugin's tools have the prefix
  `mcp__plugin_wikiphant_wikiphant-keeper__`. Update each allowlist that names the earlier prefix,
  such as the `permissions` block of `.claude/settings.json` and the `--allowedTools` flag of a
  scheduled run.
- **Hook modules.** A hook module has one entry for each document type. Rename an `adr` entry to
  `decision` and an `rfc` entry to `question`. Until you do, the hooks don't run for those
  documents, and the check warns that the entry isn't a configured document type.
- **Sections of an open question.** The migration keeps the sections that your configuration
  requires in an open question. The preset of Wikiphant requires three: Summary, Problem Statement,
  and Open Questions. To require the same three, edit the `required` and `optional` lists of the
  `question` type's `template` in the `wikiphant.config.json` file.
- **References outside the knowledge base.** Other repositories, tickets, and messages keep the
  earlier IDs. To find the document behind an earlier ID, search the `id-renames.md` file.
- **Edit hooks.** Remove the hooks of your AI coding tool that call the earlier engine after each
  edit, such as an entry in `.claude/settings.json` or `.codex/hooks.json`, together with the
  scripts they run.
- **Server registrations.** Remove MCP server entries that start the earlier engine, such as an
  entry in the knowledge base's `.mcp.json` file. With the plugin installed, a second server gives
  the agent two sets of the same tools.
- **Prose.** A migration doesn't rewrite sentences: a document that says "this ADR" still says so
  after the migration. After a status answer, read the document: for
  example, a decision that moved from `blocked` to `accepted` can still call itself blocked in its
  summary.
- **Wiki pages.** After the migration, the check can count warnings in its `xrefs` line for pages
  whose sources changed before the migration. To list those pages, see
  [The check warns about stale wiki pages](troubleshoot.md#the-check-warns-about-stale-wiki-pages).
  To refresh them, see [Refresh stale pages](maintain-the-wiki.md#refresh-stale-pages).
- **Other branches.** The migration changes the branch that you run it on. Merge long-lived
  branches before you migrate, or migrate each branch with the same answers file.
