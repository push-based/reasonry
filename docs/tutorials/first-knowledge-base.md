# Build your first knowledge base

In this tutorial, you create a knowledge base, add a page of meeting notes, and accept your first
decision. At the end, you have a git repository with one piece of evidence, one open question, and
one accepted decision.

The example is a team that agrees how fast a pull request gets its first review. The tutorial uses
Claude Code.

The agent writes its own sentences, so the wording on your screen and the titles in the file names
differ from the examples on this page. The kinds of document, their IDs, and their statuses match.

## Before you begin

Make sure that you have the following:

- Claude Code, git, and Node.js 22.18 or later.
- Access to the `push-based/wikiphant` repository on GitHub.

## Create the knowledge base

A knowledge base is a folder in git. The commands call the folder a workspace.

1. Add the Wikiphant marketplace to Claude Code. If the machine already has the marketplace, skip
   this step:

   ```bash
   claude plugin marketplace add push-based/wikiphant
   ```

2. Create a folder with a git repository in it, and go to the folder:

   ```bash
   mkdir team-kb && cd team-kb && git init
   ```

3. Before the first release of `@wikiphant/cli` on npm, link the engine into the folder: follow
   [Make the engine available](../how-to/install-wikiphant.md#make-the-engine-available). After that
   release, skip this step.
4. Create the knowledge base:

   ```bash
   npx -y @wikiphant/cli@4 init
   ```

   The command lists the files that it wrote:

   ```text
   Started a workspace in /path/to/team-kb from the engine's preset:
     wrote  AGENTS.md
     wrote  CLAUDE.md
     wrote  README.md
     wrote  wikiphant.config.json
     wrote  output/documents/.gitkeep
     wrote  source/initiatives/.gitkeep
     wrote  templates/initiative/AGENTS.md
     wrote  templates/initiative/context/charter.md
     wrote  templates/initiative/initiative.json
     wrote  wiki/index.md
   ```

5. Install the plugin for this folder:

   ```bash
   claude plugin install wikiphant@wikiphant --scope project
   ```

6. Start Claude Code in the folder:

   ```bash
   claude
   ```

7. Ask the agent which initiatives the knowledge base has. The agent answers that there are none.
   This answer shows that the plugin reaches the engine, and that the engine reads your folder.

## Start an initiative

An initiative is a folder for one project or topic. Each initiative has its own ID prefix and its
own list of tags.

1. Run the skill with a working name:

   ```text
   /wikiphant:bootstrap-initiative Team tooling
   ```

2. Answer the agent's questions. The agent asks a few questions at a time and proposes an answer
   where it can. Use these answers:
   - Name: Team tooling.
   - Prefix: `TT`. Every numbered document ID carries the prefix, such as `DEC-TT-0001`. You can't
     change the prefix after the first document.
   - Domain: choosing and changing the team's development tools and working agreements.
   - Goal: keep the team's tooling decisions and the measurements behind them in one place.
   - Owners and reviewers: the platform team. Use team names, never a person's name.
   - Tags: accept the topics that the agent proposes.
3. Read the summary that the agent shows, and approve it.

The agent creates the initiative and reports that the validation found no errors. Notice the three
new files:

```text
source/initiatives/team-tooling/initiative.json
source/initiatives/team-tooling/AGENTS.md
source/initiatives/team-tooling/context/charter.md
```

`initiative.json` holds the name, the prefix, and the tags. `AGENTS.md` is empty: it's the place for
rules that apply to this initiative only. The charter states the goal and the scope.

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
   /wikiphant:maintain-source intake source/raw/2026-01-19-review-turnaround-notes.md
   ```

4. Read the intake plan. The plan proposes one document for each line of the notes: the
   measurement becomes evidence, the agreed rule becomes a decision, and the open point becomes an
   open question. The list in the plan looks similar to this:

   ```markdown
   ### Documents to create
   1. Pull request first-review turnaround → **decision**: every pull request gets a first review within 1 business day; the team that owns the repository checks its open pull requests each morning to meet that target.
   2. December 2025 review wait-time measurement → **evidence document**, linked to the decision above: 40 PRs merged in December 2025; median wait to first review 26 hours; 9 of 40 waited more than 3 days (reported: platform team, 2026-01-19).
   3. Reviewer-on-duty rotation → **open question**: whether to add a weekly-rotating reviewer-on-duty role. Unresolved.
   ```

5. Approve the plan. The agent writes the documents.
6. If the agent offers to accept the decision, tell it to keep the decision as a draft. The notes
   say that the team agreed, so the agent can make that offer. You accept the decision in the
   following section.

Notice the three documents in the initiative's folder:

```text
source/initiatives/team-tooling/evidence/EVID-TT-0001-review-turnaround-time-december-2025.md
source/initiatives/team-tooling/decisions/DEC-TT-0001-first-review-within-1-working-day.md
source/initiatives/team-tooling/questions/Q-TT-0001-reviewer-on-duty-rotation.md
```

Open the decision. The lines at the top of the file say `status: draft`. A draft is a proposal:
nobody has to follow it.

## Accept the decision

A decision takes effect when a person accepts it. Before that, the agent tests the decision against
the rest of the knowledge base, and brings each finding to you.

1. Ask the agent to accept the decision:

   ```text
   /wikiphant:maintain-source accept DEC-TT-0001
   ```

2. Answer the finding. In this knowledge base, the agent finds one thing: the open question about
   the reviewer on duty covers the same subject as the decision. The question offers four options:
   - Keep: the finding stays as a known tension, and the decision mentions it.
   - Fix: the agent edits the decision.
   - Defer: the decision stays a draft until the finding is settled.
   - Reject: the finding ends the decision.

   Choose Keep. The team hasn't settled the reviewer on duty, and the decision works without it.
3. Give the final answer: accept.

Open the decision again. The status is `accepted`, and a new section at the end of the file records
the finding and your answer:

```markdown
## Challenge

| Finding | Sources | Answer |
| --- | --- | --- |
| Q-TT-0001 (reviewer-on-duty rotation) is open on the same ground | Q-TT-0001 | keep: already named in Alternatives Considered as held open |

Outcome: accepted.
```

The section also lists the checks that the agent ran. A person who reads the decision a year later
can see what was considered.

## Check and commit

The engine checks the whole knowledge base in one command.

1. In a terminal, in the knowledge base's folder, run the check:

   ```bash
   npx -y @wikiphant/cli@4 check
   ```

   The command prints one line for each area, and ends with `PASSED`:

   ```text
     [ ok ] source      0 error(s), 0 warning(s)
     [ ok ] xrefs       0 error(s), 0 warning(s)
     [ ok ] wiki        0 error(s), 0 warning(s)
     [ ok ] initiative  0 error(s), 0 warning(s)

   PASSED — 0 error(s), 0 warning(s)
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
- To keep the knowledge base correct as it grows, see
  [Run a review pass](../how-to/run-a-review-pass.md).
- To learn what the agent did behind each step, see
  [What the agent does during a task](../explanation/what-the-agent-does.md).
