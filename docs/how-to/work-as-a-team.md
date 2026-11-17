# Work on a knowledge base as a team

A knowledge base is a git repository, so a team shares it the way it shares code: each person
works on a branch, and a pull request brings the change to the main branch. This guide covers what
differs from code: document IDs on parallel branches, the generated graph, the check in a pull
request, and the rules that a team sets for itself.

## Make a change on a branch

Keep one piece of work on one branch: one intake, one decision, or one review pass.

1. Pull the main branch, and create a branch from it. A branch that starts from the current main
   branch lowers the chance that two people take the same document ID.
2. Do the work with the skill for the task.
3. Run the check: see [Check a knowledge base](check-a-knowledge-base.md).
4. Commit, push, and open a pull request.
5. Merge the pull request. Don't leave it open for days: the longer a branch stays open, the more
   likely it is that another branch takes the same document ID.

## Review a pull request

The check covers the form of the documents, not what they say. As a reviewer, read these points
yourself:

- For a decision that the pull request accepts, read the `## Challenge` section. The section lists
  each finding of the challenge gate and the answer that a person gave. If the section is missing,
  someone accepted the decision without the gate.
- For a status change, confirm that the document says why. A superseded document names its
  successor or carries a banner with the reason, and a rejected decision gives the reason in its
  Context section.
- For documents from intake, read them against the writing rules in the knowledge base's
  `AGENTS.md` file, such as the preset's rule that a document names roles and teams, not people.
- For every change, confirm that the check passes.

## Resolve two documents with the same ID

The engine gives a document the next free number in its initiative. If two branches each create a
document of the same type, both take the same number. After the second merge, the check fails with
a `Duplicate id` error for each of the two files. The following output comes from a copy of
Wikiphant's test knowledge base in which two files carry the ID `DEC-VT-0008`:

```text
source errors:
  - DEC-VT-0008: Duplicate id "DEC-VT-0008" — also declared by: source/initiatives/test-initiative/decisions/DEC-VT-0008-run-line-4-on-sundays.md
  - DEC-VT-0008: Duplicate id "DEC-VT-0008" — also declared by: source/initiatives/test-initiative/decisions/DEC-VT-0008-build-a-second-depot-at-westbrook.md
```

To fix the collision on the branch that merges second, follow these steps:

1. Merge the main branch into your branch.
2. Choose the next free number for your document: one more than the highest number of that type in
   the initiative.
3. Change the `id` field and the first-level heading of your document, and rename the file so
   that its name starts with the changed ID.
4. Replace the earlier ID in every document that your branch wrote: in the `links`, `resolves`,
   `succeeded_by`, and `refined_by` fields and in the text.
5. If git tracks `graph.json`, rebuild the graph.
6. Run the check.

## Keep the graph out of merge conflicts

The engine generates the `graph.json` file, and every rebuild changes it. If git tracks the file,
two branches conflict in it, and the check fails after a merge until someone rebuilds the graph.

For a shared knowledge base, ignore the file in git: see
[Keep the graph current](check-a-knowledge-base.md#keep-the-graph-current). The skills rebuild the
graph when they need it. If your team tracks the file, rebuild the graph after each merge, and
commit the result:

```bash
npx -y @wikiphant/cli@4 graph build
```

## Run the check in pull requests

A check in continuous integration keeps a failing document off the main branch. The following
GitHub Actions workflow runs the check on every pull request, and on every push to the main
branch. The workflow needs `@wikiphant/cli` on npm, so it works only after that package's first
release:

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
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npx -y @wikiphant/cli@4 check --strict
```

The workflow fetches the full history, because the check reads git to learn when each document
last changed. If the knowledge base still has warnings, leave out `--strict` until the team fixes
them.

Each person can also run the same check before every commit: see
[Add a pre-commit hook](check-a-knowledge-base.md#add-a-pre-commit-hook).

## Agree on the team's rules

Wikiphant leaves these choices to the team. Decide them, and write them in the "Local rules" section
of the knowledge base's `AGENTS.md` file, so that every agent follows them:

- Who accepts a decision. The engine records an acceptance and doesn't check who gave it. The
  `owners` and `reviewers` fields of a document carry team names, and a team can require that
  someone from the owning team answers the challenge gate.
- Whether the team accepts a decision before the pull request or during its review. If the review
  decides, open the pull request with the decision as a draft, and accept the decision on the
  branch after the discussion.
- Who runs the review pass, how often, and where the team records the date of each pass. The
  following pass needs that date.
- Who handles the reports that agents in other repositories file.
- Whether the team commits raw material, such as a transcript. Intake deletes a transcript after
  you confirm, and keeps its analysis.
