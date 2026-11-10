# Migrate a knowledge base to docs-mcp 3

A knowledge base created for an earlier engine keeps its documents and needs the contract that
docs-mcp 3 reads: the configuration file, the folder layout, the statuses, and the wiki format
changed. The `docs-mcp migrate` command makes those changes, and the `migrate-initiative` skill
runs the command with you.

Migrate when one of these applies:

- The engine refuses the workspace and names `docs-mcp migrate` in its error.
- The knowledge base carries its own copy of an engine, or skills from before kb-kit.
- You want to move one initiative from an earlier knowledge base into a current one.

## Before you begin

Prepare the knowledge base and your machine:

- Install the plugin and make the engine available: see [Install kb-kit](install-kb-kit.md).
- Open a git checkout of the knowledge base that has no uncommitted changes. The migration writes
  in place, and git is the only undo. Commit or stash your work first.
- Optional: Create a branch for the migration, so that you can review the result as a pull
  request.

## Migrate with the skill

The skill is the recommended path, because it explains each question and checks the result. On an
earlier workspace the `docs-mcp` server doesn't start, and the skill uses the command line until
the migration is done.

1. In the knowledge base's folder, start your AI coding tool and run the skill:

   ```text
   /kb-kit:migrate-initiative
   ```

2. Read the dry-run report. The agent shows each migration step with the changes it plans, and
   every file the migration removes or moves. Nothing is written yet.
3. Answer the questions. The command can't settle some changes without you, and the agent gives a
   recommendation with each one. Questions that change a document's status come first, one at a
   time. Typical questions are:
   - Whether to keep or replace a file that you customized, such as `AGENTS.md`, a README, or a
     wiki index.
   - Whether to delete a changelog. Git records the history, so the usual answer is to delete it.
   - Which status a document takes when its earlier status no longer exists. For example, an ADR
     that was `blocked` becomes `accepted` or `draft`.
   - Which ID prefix a folder uses when it has none.
   - What the initiative's `domain` is: one phrase on which work needs this knowledge base.
4. Approve the plan. The agent applies the migration, runs it a second time to confirm that
   nothing is left, rebuilds the graph, and runs `docs-mcp check`.
5. Review the check result with the agent. The agent fixes the errors that the migration caused,
   with your agreement, so that the fixes go into the migration commit.
6. Let the agent commit. The agent commits the migration on its own, with your answers in the
   commit message, and then adds the commit's hash to the `.git-blame-ignore-revs` file. The engine
   skips the commits listed there when it reports when a document last changed.
7. Restart the `docs-mcp` server in your harness. The server then reads the migrated workspace,
   and the other skills work.

For the full list of questions and the answers that the engine accepts, see the
[`migrate-initiative` skill](../../plugins/kb-kit/skills/migrate-initiative/SKILL.md).

## Migrate from the command line

To run the migration without an agent, use the `docs-mcp migrate` command in the knowledge base's
folder:

1. Run the dry run. The command writes nothing, prints each step with its planned changes and its
   questions, and exits with code `3` while questions remain:

   ```bash
   npx -y @docs-mcp/cli@3 migrate .
   ```

2. Write your answers to a JSON file outside the knowledge base. The file has the shape
   `{ "STEP": { "KEY": "ANSWER" } }`, where `STEP` is the step's ID and `KEY` is the text that the
   report prints after `ask`.
3. Run the dry run again with the answers, until the command exits with code `0`. Replace
   `ANSWERS_FILE` with the path of your file:

   ```bash
   npx -y @docs-mcp/cli@3 migrate . --answers ANSWERS_FILE
   ```

4. Apply the migration:

   ```bash
   npx -y @docs-mcp/cli@3 migrate . --execute --answers ANSWERS_FILE
   ```

5. Run the dry run one more time with the same answers. The command reports that there is nothing
   to migrate. If the command still plans a change, stop and look at that step before you run
   `--execute` again.
6. Rebuild the graph:

   ```bash
   npx -y @docs-mcp/cli@3 graph build
   ```

7. Check the workspace, and fix the errors that the migration caused:

   ```bash
   npx -y @docs-mcp/cli@3 check
   ```

8. Commit the migration on its own. Put the content of the answers file in the commit message, so
   that a later migration can reuse the answers.
9. Add the commit's hash to the `.git-blame-ignore-revs` file, and commit that file:

   ```bash
   git rev-parse HEAD >> .git-blame-ignore-revs
   ```

## Move one initiative into a current knowledge base

The migration works file by file, so an initiative from an earlier knowledge base migrates inside a
current one:

1. Check that no initiative in the current knowledge base uses the same folder name or the same ID
   prefix. If one does, choose another name or prefix first.
2. Copy the initiative's folder into `source/initiatives/` of the current knowledge base.
3. Commit the copy as it is, on its own. Don't list this commit in `.git-blame-ignore-revs`: the
   commit records when the documents arrived.
4. Run the migration from the root of the current knowledge base, with the skill or from the
   command line.

## Clean up after the migration

The migration changes the documents and the configuration. It doesn't remove the tooling that an
earlier knowledge base carried, and it doesn't rewrite prose. Go through this list after the
migration commit:

- **Embedded engine.** A knowledge base that was created from a template can hold its own copy of
  the engine, such as a `packages/` folder, engine scripts in `scripts/`, and a `visualization/`
  folder. Delete the copy, and delete the `package.json` scripts that call it. kb-kit starts the
  engine itself.
- **Earlier skills and agents.** Delete the skills and agents that the knowledge base carried in
  `.claude/skills/` and `.claude/agents/`. The kb-kit skills replace them, and an earlier skill
  that shares a name with a kb-kit skill, such as `maintain-source`, can load in place of the
  kb-kit one.
- **Pre-commit hook.** A hook that runs the earlier engine rejects the migrated documents. Point
  the hook at the current engine: see
  [Add a pre-commit hook](check-a-knowledge-base.md#add-a-pre-commit-hook).
- **Edit hooks.** Remove harness hooks that call the earlier engine after each edit, such as an
  entry in `.claude/settings.json` or `.codex/hooks.json`, together with the scripts they run.
- **Server registrations.** Remove MCP server entries that start the earlier engine, such as an
  entry in the knowledge base's `.mcp.json` file. With the plugin installed, a second server gives
  the agent two sets of the same tools.
- **Prose.** A migration doesn't rewrite sentences. After a status answer, read the document:
  for example, an ADR that moved from `blocked` to `accepted` can still call itself blocked in its
  summary.
- **Wiki pages.** `docs-mcp check` warns with `wiki_page_stale` about each page whose sources
  changed before the migration. To refresh those pages, see
  [Refresh stale pages](maintain-the-wiki.md#refresh-stale-pages).
- **Other branches.** The migration changes the branch that you run it on. Merge long-lived
  branches before you migrate, or migrate each branch with the same answers file.
