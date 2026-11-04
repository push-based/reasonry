---
name: migrate-initiative
description: >
  Bring a workspace, or an initiative from an older workspace, up to the contract the installed
  docs-mcp engine reads: run docs-mcp migrate as a dry run, settle its questions with the person in
  one batch, apply it, commit it, and check the result. Use when the engine refuses a workspace and
  suggests docs-mcp migrate, after upgrading the engine to a new major version, when onboarding an
  initiative from an older deployment, or when an initiative's manifest is missing or corrupt.
  Triggers on phrases like "migrate this workspace", "migrate this initiative", "the engine says
  run migrate", "bring this corpus up to date". NOT FOR: starting a new initiative (use
  bootstrap-initiative); writing or changing documents (use maintain-source).
argument-hint: "Optional: the path of the workspace, or of an initiative folder from an older workspace"
---

# Migrate initiative

The engine owns the migration: `docs-mcp migrate` knows each step from an older contract to its own.
This skill runs it, puts its questions to the person, and checks the result.

## 1. Prepare

1. **Find the workspace root**: the folder with `docs-mcp.config.json`. For an initiative from an
   older workspace, copy its folder into `source/initiatives/` of the current workspace first. The
   migration works by file, so running it on the workspace root migrates the copied initiative too.
2. **Repair a broken manifest.** If an initiative's `initiative.json` is missing or doesn't parse,
   call `recover_initiative` with the slug, dry run first. It rebuilds the manifest from the charter
   and the tags in use.
3. **Check git.** The workspace must be a git checkout with no uncommitted changes: `--execute`
   writes in place, and git is the only undo. If the tree isn't clean, say so and stop until the
   person commits or stashes their work.

## 2. Dry run

Run `docs-mcp migrate <workspace>`. It writes nothing. It prints each step with the changes it
plans and the questions it needs a person to answer, and it exits with 3 while questions remain.

## 3. Settle the questions

Put the questions to the person as one batch
([conversation.md](../maintain-source/references/conversation.md)), grouped by step, each with the
step's question text, your recommendation, and why. Typical questions:

| Step | Question | Usual answer |
| --- | --- | --- |
| A README, `wiki/index.md`, `wiki/log.md`, or `AGENTS.md` that differs from every shipped version | Delete, replace, or keep it | Read the file first: keep only what holds the workspace's own content |
| A changelog | Delete or keep it | Delete: git records history |
| A Markdown file without frontmatter in a type folder | A date to make it a document of the folder's type, or `move` | A date when the file is the document the folder implies |
| An initiative without a `domain` | One phrase on which work needs this knowledge base | Draft it from the charter |
| A document retired with no successor | The reason, for its banner | From the document's body or history |

Write the answers to a JSON file outside the workspace, shaped
`{ "<step>": { "<key>": "<answer>" } }`, and run the dry run again with `--answers <file>` until it
exits with 0.

## 4. Apply and commit

1. Run `docs-mcp migrate <workspace> --execute --answers <file>`.
2. Run the dry run again: it must report nothing to migrate.
3. Commit the migration on its own.
4. Add the commit's full hash to `.git-blame-ignore-revs` at the top of the repository, and commit
   that. The engine skips the commits listed there when it reports when a document last changed, so
   the migration doesn't make every wiki page look stale.

## 5. Check

Call `rebuild_graph`, then `validate`. Report errors and warnings by kind. A `wiki_page_stale`
warning that remains means the source changed for real before the migration; `maintain-knowledge`
refreshes those pages on request.

## Returns

| Field | Value |
| --- | --- |
| Workspace | The path, and the initiative copied in, if any |
| Questions | Each question and its answer |
| Changes | The steps that changed files, with counts |
| Commits | The migration commit and the `.git-blame-ignore-revs` commit |
| Validation | The `validate` result |
