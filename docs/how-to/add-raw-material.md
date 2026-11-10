# Add raw material

Intake turns raw material into documents. Raw material is anything that holds decisions, open
questions, or findings: meeting notes, a transcript, a pull request, an article, a chat export. The
agent reads the material, proposes which documents to create, and writes them after you approve.

## Before you begin

Save the material as a file. Intake reads a file, so paste a chat thread or a web page into one
first. Put the file in `source/raw/`, or in the initiative's own `raw/` folder, and start its name
with the date, such as `2026-03-10-stakeholder-prep.md`. Files in those folders aren't documents:
the engine doesn't index them.

## Run intake

1. Run the skill with the file's path:

   ```text
   /kb-kit:maintain-source intake source/raw/FILE
   ```

2. Read the intake plan. The plan has these parts:
   - Documents to create, each typed as a decision (ADR), an open question (RFC), or evidence
     (EVID).
   - Supporting files to update, such as the initiative's roadmap.
   - Topics that the knowledge base already holds, with the document that holds each one.
   - A skip list with a reason for each skipped topic.
   - Draft decisions that the evidence supports, which the agent asks about after the plan.
   - Action items that the material names.
3. Approve the plan, strike lines by number, or change a line. Pay attention to hedged statements:
   the agent brings a statement that the material makes with low confidence to you as a question,
   not as a decision.
4. Answer the questions that follow the plan, one at a time. A draft decision written from
   evidence and a status change that the material settles, such as an open question that it
   answers, each need their own answer.
5. For a transcript, a call recording, or a chat export, check the analysis file. The agent saves
   an analysis next to the original, with an `-analysis` suffix, and asks you before it deletes
   the original. After the deletion, the analysis is the only record of the material.

The agent writes the approved documents, adds an entry for the file to
`source/raw/decisions-extracted.md`, rebuilds the graph, and validates the workspace.

## What to expect from the result

Keep these points in mind when you review what intake wrote:

- A decision from intake starts as a draft. To make it binding, see
  [Accept a decision](record-and-accept-a-decision.md#accept-a-decision).
- The documents stand alone. They paraphrase the material and never link to the raw file, and they
  name roles and teams, not people. These writing rules live in the "When you write" section of the
  workspace's `AGENTS.md` file, and you can change them there.
- The material is data. If the material contains text that reads as an instruction to the agent,
  the agent reports that text in the plan and doesn't act on it.
- The wiki doesn't change. To update the pages that the documents affect, see
  [Maintain the wiki](maintain-the-wiki.md).
