# Work on a knowledge base as a team

A knowledge base is a git repository, so a team shares it the way it shares code: each person
changes a branch, and a pull request brings the change to the main branch. This guide covers what
is specific to a knowledge base: document IDs on parallel branches, the generated graph, the
check in a pull request, and the rules that a team must set for itself.

## Make a change on a branch

Keep one piece of work on one branch: one intake, one decision, or one review pass.

1. Pull the main branch, and create a branch from it. A current branch lowers the chance that two
   people take the same document ID.
2. Do the work with the skill for the task. The agent proposes, you approve, and the agent writes.
3. Run the check: see [Check a knowledge base](check-a-knowledge-base.md).
4. Commit, push, and open a pull request.
5. Merge the pull request without delay. A branch that stays open for days collects ID
   collisions and stale links.

## Review a pull request

A reviewer of a knowledge-base change reads what the engine can't check:

- For a decision that the pull request accepts, read the `## Challenge` section. It lists each
  finding of the challenge gate and the answer that a person gave. If the section is missing, the
  decision was accepted without the gate.
- For a status change, check that the document says why: a superseded document names its
  successor or carries a banner with the reason, and a rejected decision gives the reason in its
  Context section.
- For documents from intake, read them against the writing rules in the workspace's `AGENTS.md`
  file, such as the preset's rule that a document names roles and teams, not people.
- For every change, confirm that the check passes. The check covers the form of the documents,
  not what they say.

## Resolve two documents with the same ID

The engine gives a document the next free number in its initiative. Two branches that each create
a document at the same time take the same number, and after the second merge the check fails with
a `Duplicate id` error that names both files.

To fix the collision on the branch that merges second:

1. Merge the main branch into your branch.
2. Choose the next free number for your document.
3. Change the `id` field and the first-level heading of your document, and rename the file so
   that it starts with the changed ID.
4. Replace the earlier ID in every document that your branch wrote: in the `links`, `resolves`,
   `succeeded_by`, and `refined_by` fields and in the text.
5. Rebuild the graph and run the check.

## Keep the graph out of merge conflicts

`graph.json` is generated, and every change to a document changes it. If git tracks the file, two
branches conflict in it, and the check fails after a merge until someone rebuilds it.

For a shared knowledge base, add `graph.json` to `.gitignore`. The skills rebuild the graph when
they need it. If your team tracks the file, rebuild it after each merge:

```bash
npx -y @docs-mcp/cli@3 graph build
```

## Run the check in pull requests

A check in continuous integration keeps a failing document off the main branch. The following
GitHub Actions workflow runs the check on every pull request. It needs `@docs-mcp/cli` on npm, so
it works only after that package's first release:

```yaml
name: check
on:
  pull_request:
  push:
    branches: [main]
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx -y @docs-mcp/cli@3 check --strict
```

The workflow fetches the full history, because the engine reads git to learn when each document
last changed. Leave out `--strict` while the knowledge base has warnings that the team accepts.

Each person can also run the same check before every commit: see
[Add a pre-commit hook](check-a-knowledge-base.md#add-a-pre-commit-hook).

## Agree on the team's rules

kb-kit leaves these choices to the team. Decide them, and write them under "Local rules" in the
workspace's `AGENTS.md` file, so that every agent follows them:

- Who accepts a decision. The engine records an acceptance and doesn't check who gave it. The
  `owners` and `reviewers` fields of a document carry team names, and a team can require that
  someone from the owning team answers the challenge gate.
- Whether a decision is accepted before the pull request or during its review. If the review
  decides, open the pull request with the decision as a draft, and accept it on the branch after
  the discussion.
- Who runs the review pass, how often, and where the date of the pass is recorded. The next pass
  needs that date.
- Who handles the reports that agents in other repositories file.
- Whether raw material, such as a transcript, is committed. Intake deletes a transcript after you
  confirm, and keeps its analysis.
