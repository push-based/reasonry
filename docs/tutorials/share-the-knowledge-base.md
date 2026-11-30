# Share the knowledge base

In this tutorial, you make the knowledge base useful to people and agents outside your team. You
generate wiki pages, write a one-page summary for another team, and let an agent in another
repository read the decisions. At the end, the knowledge base has wiki pages and one
deliverable, and a second folder has an agent that answers from your decision.

This tutorial continues [Build your first knowledge base](first-knowledge-base.md), and uses the
same example: a team that agreed how fast a pull request gets its first review.

The agent writes its own sentences, so the wording on your screen and the titles in the file names
differ from the examples on this page. The kinds of page, the document IDs, and the statuses match.

## Before you begin

Make sure that you have the following:

- The `team-knowledge` folder from the first tutorial, with the accepted decision `DEC-TT-0001`
  and a commit that holds it.
- Claude Code, started in the `team-knowledge` folder.

## Generate the wiki

The documents record what the team decided and why. A wiki page gives a reader the result: the
agent writes it from the documents, and each statement on it names the document that it comes
from.

1. Ask the agent to generate the pages for the initiative:

   ```text
   /reasonry:maintain-knowledge generate team-tooling
   ```

2. Read the page plan. The plan lists the pages that the agent wants to write, with the documents
   behind each page, and the pages that it leaves out. With one accepted decision, the plan is
   short: an overview of the initiative, and often a page for the review target.
3. Approve the plan. The agent writes the pages, rebuilds the graph, and validates the knowledge
   base.

Notice the new files in the `wiki/team-tooling/` folder. The overview is always there, and the
engine writes the `index.md` file, which lists the folder's pages:

```text
wiki/team-tooling/index.md
wiki/team-tooling/overview.md
wiki/team-tooling/pull-request-review-sla.md
```

Open the overview. The lines at the top of the file list the documents that the page cites, and
each statement in the body ends with the ID of its document. The following excerpt is shortened:

```markdown
---
type: initiative
title: Team tooling — Overview
initiative: team-tooling
sources:
  - id: DEC-TT-0001
    resource: ../../source/initiatives/team-tooling/decisions/DEC-TT-0001-first-review-sla-for-pull-requests.md
  - id: EVID-TT-0001
    resource: ../../source/initiatives/team-tooling/evidence/EVID-TT-0001-review-turnaround-baseline-december-2025.md
  - id: Q-TT-0001
    resource: ../../source/initiatives/team-tooling/questions/Q-TT-0001-reviewer-on-duty-rotation-for-pull-requests.md
---

## Where this initiative stands

- **Settled:** every pull request gets a first review within 1 working day, met by the owning team checking its open pull requests each morning (DEC-TT-0001).
- **Measured:** the December 2025 baseline behind that target (EVID-TT-0001).
- **Open:** whether to add a weekly-rotating reviewer-on-duty role (Q-TT-0001).
```

The page separates what is settled from what is open, so a reader can tell the rule from the
point that nobody has decided.

## Write a summary for another team

A wiki page is for anyone who looks something up. A deliverable is a document that you write for
one audience, and that you edit by hand afterward. Reasonry has no skill for a deliverable: you
ask in plain words.

1. Ask the agent for the document:

   ```text
   Write a one-page summary of the code review rules for a team that joins next month. Use the
   team-tooling initiative, and save it in output/documents/.
   ```

2. Open the new file in the `output/documents/` folder. Notice the line under each claim:

   ```markdown
   Every pull request gets a first review within 1 working day. The clock starts when the
   pull request opens.
   _Source: DEC-TT-0001 §Decision_

   Whether to add a weekly-rotating reviewer-on-duty role is unsettled.
   _Source: Q-TT-0001 (question, open) §Open Questions_
   ```

   The first line cites an accepted decision, so it needs no more. The second line cites an open
   question, and the citation says so. The new team can see which sentence is a rule and which one
   is still under discussion.

The agent cites its sources because a rule in the knowledge base's `AGENTS.md` file tells it to.
The agent also leaves out what the knowledge base doesn't hold: the summary says that no decision
covers approval counts or checklists, and it invents no rule for them.

## Let an agent in another repository read the decisions

The people who write code work in other repositories. An agent there can read and search the
knowledge base through the Reader server, which offers no tool that changes a document.

1. In a terminal, create a second folder next to the knowledge base, and go to the folder:

   ```bash
   mkdir ../team-app && cd ../team-app && git init
   ```

2. Save this content as the `.mcp.json` file in the `team-app` folder:

   ```json
   {
     "mcpServers": {
       "team-knowledge": {
         "command": "sh",
         "args": ["-c", "cd KB_DIR && exec npx -y @push-based/reasonry@2 serve --reader"]
       }
     }
   }
   ```

   Replace `KB_DIR` with the absolute path of the `team-knowledge` folder.

3. Start Claude Code in the `team-app` folder, and approve the `team-knowledge` server when Claude
   Code asks.
4. Ask the agent a question that the knowledge base answers:

   ```text
   How fast does a pull request get its first review? Name the document that says so, and its
   status.
   ```

   The agent searches the knowledge base and answers from the decision:

   ```markdown
   **PR first-review time:** 1 working day, measured from when the pull request opens.

   **Document:** DEC-TT-0001, "First-review SLA for pull requests," status **accepted**.
   ```

The agent in `team-app` named the document and its status, so you can check the answer. It read
the decision in your `team-knowledge` folder: nothing was copied.

## Check and commit

The wiki pages and the summary are files in the knowledge base, so they go into git with the
documents.

1. Go back to the `team-knowledge` folder, and run the check:

   ```bash
   npx -y @push-based/reasonry@2 check
   ```

   The command ends with `PASSED — 0 error(s), 0 warning(s)`.

2. Stage the files, and commit them:

   ```bash
   git add -A && git commit -m "Add the wiki pages and the summary for new teams"
   ```

## What you built

The knowledge base now serves three kinds of reader. A person reads the wiki, a new team reads the
summary, and an agent in another repository asks the Reader server. All three trace back to the
same accepted decision.

That link has a consequence: when the decision changes, the pages and the summary are out of
date. The next tutorial changes the decision and shows how Reasonry finds what to update.

## Next steps

Continue with the tutorial or the guide for your next task:

- To replace the decision and update what depends on it, follow
  [Change a decision](change-a-decision.md).
- To refresh or remove a page, and to export a bundle for a tool that reads files, see
  [Maintain the wiki and write deliverables](../how-to/maintain-the-wiki.md).
- To tell the other repository's agent when to consult the knowledge base, see
  [Connect a consumer repository](../how-to/connect-a-consumer-repository.md).
