# Add raw material

Intake turns raw material into documents. Raw material is anything that holds decisions, open
questions, or findings: meeting notes, a transcript, a pull request, an article, a chat export. You
give the agent a file, approve a plan, and get the documents.

## Before you begin

Save the material as a file, because intake reads a file. Paste a chat thread or a web page into a
file first. Put the file in `source/raw/`, or in the initiative's own `raw/` folder, and start its
name with the date, such as `2026-03-10-stakeholder-prep.md`. Files in those folders aren't
documents, and the engine doesn't index them.

## Run intake

1. Run the skill with the file's path:

   ```text
   /wikiphant:maintain-source intake source/raw/FILE
   ```

2. Read the intake plan. The numbered lines are the documents that the agent wants to create. The
   following excerpt comes from the plan for the meeting notes in the
   [tutorial](../tutorials/first-knowledge-base.md):

   ```markdown
   ### Documents to create
   1. Pull request first-review turnaround → **decision**: every pull request gets a first review within 1 business day; the team that owns the repository checks its open pull requests each morning to meet that target.
   2. December 2025 review wait-time measurement → **evidence document**, linked to the decision above: 40 PRs merged in December 2025; median wait to first review 26 hours; 9 of 40 waited more than 3 days (reported: platform team, 2026-01-19).
   3. Reviewer-on-duty rotation → **open question**: whether to add a weekly-rotating reviewer-on-duty role. Unresolved.

   ### Already captured
   - None.

   ### Skip list
   - None.
   ```

   The plan also lists the supporting files to update, such as the initiative's roadmap, and the
   action items that the material names.

3. Approve the plan, strike lines by number, or change a line. Read the skip list before you
   approve: a topic on that list gets no document.
4. Answer the questions that follow the plan. Each one arrives on its own, with options and the
   agent's recommendation. The agent asks in these cases:
   - The material states something with little confidence. The agent asks you, and doesn't write a
     decision on its own.
   - The material says that the team already decided. The agent can offer to accept the decision.
     If you agree, the agent first asks about each finding of the challenge gate: see
     [Accept a decision](record-and-accept-a-decision.md#accept-a-decision). To keep the decision
     as a draft, tell the agent so.
   - Several pieces of evidence agree on an approach that no decision covers. The agent proposes a
     draft decision.
5. If the material is a transcript, a call recording, or a chat export, check the analysis file.
   The agent saves an analysis next to the original, with an `-analysis` suffix, and asks before it
   deletes the original. After the deletion, the analysis is the only record of the material.

## Review the result

The agent ends with a list of what it wrote. For the tutorial's notes, the list looks like this:

```markdown
- **EVID-TT-0001** — December 2025 PR first-review wait times (median 26h, 9/40 over 3 days)
- **DEC-TT-0001** (draft) — First review within 1 working day, enforced by the owning team's daily check, links to the evidence document
- **Q-TT-0001** (open) — Reviewer-on-duty weekly rotation, the unresolved question, links to the decision
```

Check these points when you review the documents:

- A decision stays a draft unless you accept it in step 4. To accept it later, see
  [Accept a decision](record-and-accept-a-decision.md#accept-a-decision).
- The documents paraphrase the material and never link to the raw file. They name roles and teams,
  not people. To change these writing rules, edit the "When you write" section of the knowledge
  base's `AGENTS.md` file.
- The agent adds an entry for the file to `source/raw/decisions-extracted.md`, so that you can see
  later which material produced which document. The entry for the tutorial's notes looks like this:

  ```markdown
  ## source/raw/2026-01-19-review-turnaround-notes.md (2026-11-16)

  - December 2025 PR first-review wait measurement → EVID-TT-0001
  - First review within 1 working day, enforced by an owning-team daily check → DEC-TT-0001 (draft)
  - Reviewer-on-duty weekly rotation → Q-TT-0001 (open)
  ```
- The wiki doesn't change. To update the pages that the new documents affect, see
  [Maintain the wiki](maintain-the-wiki.md).

## How intake decides what to propose

Before the plan reaches you, a second agent sorts the material, and the first agent checks that
result for invented details, for duplicates, and for instructions hidden in the material. For those
steps and the reasons for them, see
[Intake: from raw material to documents](../explanation/what-the-agent-does.md#intake-from-raw-material-to-documents).
