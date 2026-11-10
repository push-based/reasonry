# Build your first knowledge base

In this tutorial, you create a knowledge base, start an initiative in it, turn a page of meeting
notes into documents, and accept your first decision. At the end, you have a git repository with
one piece of evidence, one open question, and one accepted decision, all checked by the engine.

The tutorial uses Claude Code and takes the example of a team that decides how fast a pull request
gets its first review.

## Before you begin

Make sure that you have the following:

- Claude Code, git, and Node.js 22.18 or later.
- Access to the `push-based/kb-kit` repository on GitHub.
- The kb-kit marketplace on your machine. If you haven't added the marketplace, add it:

  ```bash
  claude plugin marketplace add push-based/kb-kit
  ```

## Create the workspace

A knowledge base is a folder in git, which kb-kit calls a workspace.

1. Create a folder with a git repository in it, and go to the folder:

   ```bash
   mkdir team-kb && cd team-kb && git init
   ```

2. Before the first release of `@docs-mcp/cli` on npm, link the engine into the folder: follow
   [Make the engine available](../how-to/install-kb-kit.md#make-the-engine-available). After that
   release, skip this step.
3. Start the workspace. The command copies the engine's preset and lists the files that it wrote:
   `AGENTS.md`, `CLAUDE.md`, `README.md`, `docs-mcp.config.json`, and files in `source/`, `wiki/`,
   `output/`, and `templates/`:

   ```bash
   npx -y @docs-mcp/cli@3 init
   ```

4. Install the plugin for this folder:

   ```bash
   claude plugin install kb-kit@kb-kit --scope project
   ```

5. Start Claude Code in the folder:

   ```bash
   claude
   ```

6. Ask the agent which initiatives the knowledge base has. The agent calls the `get_config` tool
   and answers that there are none. This answer shows that the `docs-mcp` server runs and reads
   your workspace.

## Start an initiative

An initiative is a folder for one project or topic. Each initiative has its own ID prefix and its
own list of tags.

1. Run the skill with a working name:

   ```text
   /kb-kit:bootstrap-initiative Team tooling
   ```

2. Answer the interview. The agent asks a few questions at a time and proposes a draft where it
   can. Use these answers:
   - Name: Team tooling.
   - Prefix: `TT`. Every numbered document ID carries it, such as `ADR-TT-0001`, and you can't
     change it after the first document.
   - Domain: choosing and changing the team's development tools and working agreements.
   - Goal: keep the team's tooling decisions and the measurements behind them in one place.
   - Owners and reviewers: the platform team. Use team names, never a person's name.
   - Tags: accept the topics that the agent proposes, or rename them.
3. Read the summary that the agent shows: the values for the initiative, the ID shapes, and the
   charter text. Approve it, or name the lines to change.

The agent creates `source/initiatives/team-tooling/` with an `initiative.json` manifest, an empty
`AGENTS.md` for the initiative's own rules, and a charter in `context/`. Then it rebuilds the graph
and validates the workspace. The validation reports no errors.

## Add your first material

Raw material is anything that holds decisions, questions, or findings: notes, a transcript, an
article. The agent reads it and proposes documents.

1. Create the folder for raw material:

   ```bash
   mkdir -p source/raw
   ```

2. Save these notes as `source/raw/2026-01-19-review-turnaround-notes.md`:

   ```markdown
   # Review turnaround: notes from the tooling sync

   - The platform team looked at the 40 pull requests merged in December 2025. The median wait
     for a first review was 26 hours, and 9 pull requests waited more than 3 days.
   - The team agreed: every pull request gets a first review within 1 working day. The team that
     owns the repository checks its open pull requests each morning.
   - Still open: whether to add a reviewer on duty who rotates each week. Nobody has chosen.
   ```

3. Run intake on the file:

   ```text
   /kb-kit:maintain-source intake source/raw/2026-01-19-review-turnaround-notes.md
   ```

4. Read the intake plan. The agent lists the documents to create, with a reason for each. For
   these notes, expect a piece of evidence (EVID) for the measurement, a decision (ADR) for the
   agreed rule, and an open question (RFC) for the reviewer on duty. The agent decides from the
   text, so your plan can differ in detail.
5. Approve the plan, or strike lines by number. The agent writes the documents, records the
   outcome in `source/raw/decisions-extracted.md`, and validates the workspace.

Look at the result in `source/initiatives/team-tooling/`: the evidence is in `evidence/`, the
decision in `decisions/`, and the question in `proposals/`. The decision's frontmatter says
`status: draft`. A draft records a proposal. It doesn't bind anyone yet.

## Accept the decision

A decision takes effect when a person accepts it. Before that, the agent challenges the decision
against the rest of the knowledge base.

1. Ask the agent to accept the decision. Use the ID that the intake reported:

   ```text
   /kb-kit:maintain-source accept ADR-TT-0001
   ```

2. Answer each finding. The agent looks for earlier decisions on the same subject, evidence that
   is out of date, open questions that the decision must acknowledge, contradictions with binding
   decisions, and gaps in the decision itself, such as a rule with no named actor. Each finding
   arrives as its own question with four options:
   - Keep: the finding stays as a known tension, and the decision names it.
   - Fix: the agent edits the decision.
   - Defer: the decision stays a draft until the finding is settled.
   - Reject: the finding ends the decision.
3. Give the final answer: accept or reject. Accept the decision.

The decision's status becomes `accepted`, and a `## Challenge` section in the document records
each finding and your answer. A later reader can see what was considered.

## Check and commit

The engine checks the whole workspace in one command, and git records the result.

1. In a terminal, in the workspace's folder, run the check. The command ends with `PASSED`:

   ```bash
   npx -y @docs-mcp/cli@3 check
   ```

2. Stage the files:

   ```bash
   git add -A
   ```

3. Commit them:

   ```bash
   git commit -m "Add the team tooling initiative and its first decision"
   ```

## What you built

You have a knowledge base that answers three questions for one subject: what the team decided, on
what evidence, and what is still open. You also used the cycle that every later change follows:
the agent proposes, you approve, the agent writes, and the engine checks.

## Next steps

Continue with the guide for your next task:

- To add more material, see [Add raw material](../how-to/add-raw-material.md).
- To settle the open question, see [Research a topic](../how-to/research-a-topic.md).
- To let an agent in another repository read the knowledge base, see
  [Connect a consumer repository](../how-to/connect-a-consumer-repository.md).
- To keep the knowledge base true over time, see [Run a review pass](../how-to/run-a-review-pass.md).
