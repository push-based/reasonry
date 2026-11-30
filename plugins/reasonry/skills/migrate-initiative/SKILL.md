---
name: migrate-initiative
description: >
  Bring a workspace, or an initiative from an older workspace, up to the contract the installed
  Reasonry engine reads: run reasonry migrate as a dry run, settle its plan and questions with the
  person, apply it, check the result, and commit it. Use when the engine refuses a workspace and
  suggests reasonry migrate, after upgrading the engine to a new major version, when onboarding an
  initiative from an older deployment, or when an initiative's manifest is missing or corrupt.
  Triggers on phrases like "migrate this workspace", "migrate this initiative", "the engine says
  run migrate", "bring this corpus up to date". NOT FOR: starting a new initiative (use
  bootstrap-initiative); writing or changing documents (use maintain-source).
argument-hint: "Optional: the path of the workspace, or of an initiative folder from an older workspace"
---

# Migrate initiative

The engine owns the migration: `reasonry migrate` knows each step from an older contract to its own.
This skill runs it, puts its plan and questions to the person, and checks the result.

Run every engine command at the major version the plugin's server uses: `npx -y
@push-based/reasonry@2`, or `reasonry` where the project installs that major version. Another
major version writes a configuration the plugin's server refuses. On an older workspace the server
refuses the configuration and doesn't start, so its MCP tools don't exist until the migration is
done and the server restarts. This skill uses the command line until then.

## 1. Prepare

1. **Find the workspace root**: the folder with `reasonry.config.json`. In a workspace of an earlier
   engine, the file is `wikiphant.config.json` or `docs-mcp.config.json`, and in a workspace older than that file, the root is
   the folder that holds `source/initiatives/`.
2. **Check git.** The workspace must be a git checkout with no uncommitted changes: `--execute`
   writes in place, and git is the only undo. If the tree isn't clean, say so and stop until the
   person commits or stashes their work.
3. **Copy an older initiative in.** For an initiative from an older workspace, first call
   `get_config` and check that no initiative in the current workspace has the folder's slug or the
   prefix its document IDs use. If one does, say so and stop until the person picks another slug or
   prefix. Then copy the folder into `source/initiatives/` of the current workspace, and commit the
   copy as is, on its own. Don't list
   that commit in `.git-blame-ignore-revs`: it records when the documents arrived. The migration
   works by file, so running it on the workspace root migrates the copied initiative too.

## 2. Dry run

Run `npx -y @push-based/reasonry@2 migrate <workspace>`. It writes nothing. It prints each step
with the changes it plans and the questions it needs a person to answer, and it exits with 3 while
questions remain.

## 3. Settle the plan and the questions

Show the person the dry-run report as one batch
([conversation.md](../maintain-source/references/conversation.md)), grouped by step: the planned
changes, with a count per step and every `delete` and `move` line, then the questions, each with the
step's question text, your recommendation, and why. An answer that changes a document's status (the
`status-sets` questions) is a one-at-a-time question: ask those first. Typical questions, by step ID,
with the answers the engine accepts:

| Step | Question | Answers | Usual answer |
| --- | --- | --- | --- |
| `workspace-files`, `okf-reserved-files`, `agents-md` | A README, `wiki/index.md`, `wiki/log.md`, `wiki/SCHEMA.md`, or `AGENTS.md` that differs from every shipped version | `delete` or `keep` for a README, `wiki/log.md`, and `wiki/SCHEMA.md`; `replace` or `keep` for `wiki/index.md` and `AGENTS.md` | Read the file first: keep only what holds the workspace's own content. Keeping `AGENTS.md` means you move its general rules out by hand |
| `changelogs` | A changelog | `delete` or `keep` | `delete`: git records history |
| `untyped-files` | A Markdown file without frontmatter in a type folder | A date (`YYYY-MM-DD`) to make it a document of the folder's type, or `move` | A date when the file is the document the folder implies |
| `initiative-prefix` | A folder with no ID prefix | The prefix, such as `VT`, or `none` to leave the folder outside the initiatives | The prefix its document IDs use |
| `status-sets` | A decision that was `blocked` | `accept` or `draft` | `accept` when the body states the condition it waits on |
| `status-sets` | A status the type no longer has | One of the statuses the question lists | The status the document's body supports |
| `status-sets` | A document retired with no successor | The reason, for its banner | From the document's body or history |
| `okf-pages` | A wiki page that cites an ID no document has | Fix the ID by hand, or `keep` | Fix the ID |
| `initiative-domain` | An initiative without a `domain` | One phrase on which work needs this knowledge base | Draft it from the charter |

Some questions ask for an edit, not an answer: rename one of two files that collide, move
`source/reports/README.md` out of its folder, fix a cited ID, repair a manifest, or rename a type of
the workspace's own that is called `decision` or `question` (`plain-type-names`). Make that edit
after the person agrees, then run the dry run again. Never answer such a question with a word it
doesn't offer: some steps then skip the file and the run exits with 0.

A manifest that isn't a JSON object (`initiative-prefix`) is the one repair with a tool. A manifest
that parses as JSON goes through the migration, which keeps its tags and `recommends`; never call
`recover_initiative` on it. For one that doesn't parse:

- In a workspace the server reads, call `get_skill` with `corpus-maintenance` first. Then call
  `recover_initiative` with `slug` and `domain`, dry run first. The tool replaces the tag
  vocabulary with the tags the documents use and empties
  `recommends`, so review its proposal with the person before you call it with `execute`.
- In an older workspace, the server isn't running: repair the file by hand.

A missing manifest needs no repair: the migration creates one from the charter's prefix, or asks
for the prefix.

Write the answers to a JSON file outside the workspace, shaped
`{ "<step>": { "<key>": "<answer>" } }`, where the key is the one the report prints after `ask`.
Run the dry run again with `--answers <file>` until it exits with 0.

## 4. Apply and check

1. Run `npx -y @push-based/reasonry@2 migrate <workspace> --execute --answers <file>`.
2. Run the dry run again with the same `--answers <file>`: it must report nothing to migrate. If it
   still plans a change, stop and report the step and the change. Don't run `--execute` again.
3. From the workspace root, run `npx -y @push-based/reasonry@2 graph build`, then `npx -y
   @push-based/reasonry@2 check`. Report errors and warnings by kind. Fix the errors the migration
   caused, with the person's agreement, and run both commands again, so the fixes go into the
   migration commit. A `wiki_page_stale` warning that remains means the source changed for real
   before the migration; `maintain-knowledge` refreshes those pages on request.
4. If the report lists the `plain-type-names` step, the migration renamed the `adr` and `rfc` types
   to `decision` and `question`, and with them the IDs: `ADR-VT-0001` became `DEC-VT-0001`, and
   `RFC-VT-0001` became `Q-VT-0001`. Tell the person what the step wrote and what it left alone:
   - `id-renames.md` at the workspace root lists each earlier ID with its replacement. Commit it
     with the migration.
   - The step renames IDs and type names, not prose. A sentence that says "this ADR" still says
     so. Offer to list those sentences with a text search, and change them only on request.
   - A hook module that has an `adr` or `rfc` entry no longer runs for those documents, and `check`
     warns that the entry isn't a configured type. The person renames the entry to `decision` or
     `question`.
   - References outside the workspace keep the earlier IDs: other repositories, tickets, and chat
     messages.

## 5. Commit

1. Commit the migration on its own. Put the answers file's content in the commit message, so the
   next migration can reuse the `keep` answers.
2. Add the commit's full hash to `.git-blame-ignore-revs` at the top of the repository, and commit
   that. The engine skips the commits listed there when it reports when a document last changed, so
   the migration doesn't make every wiki page look stale.
3. If the server refused the workspace in step 1, ask the person to restart the `reasonry-keeper` server,
   so its tools read the migrated workspace.

## Returns

| Field | Value |
| --- | --- |
| Workspace | The path, and the initiative copied in, if any |
| Questions | Each question and its answer |
| Changes | The steps that changed files, with counts |
| Commits | The copy commit, if any, the migration commit, and the `.git-blame-ignore-revs` commit |
| Validation | The `check` result |
