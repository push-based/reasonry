# Change a decision

In this tutorial, the evidence changes, and you replace an accepted decision. You add new notes,
look at where the documents disagree, accept a decision that replaces the earlier one, and run a
review pass that updates the wiki pages that the change left out of date. At the end, the earlier decision is still in the
knowledge base, marked as superseded, and every page and summary states the current rule.

This tutorial continues [Share the knowledge base](share-the-knowledge-base.md), and uses the same
example: a team that agreed how fast a pull request gets its first review.

The agent writes its own sentences, so the wording on your screen and the titles in the file names
differ from the examples on this page. The kinds of document, their IDs, and their statuses match.

## Before you begin

Make sure that you have the following:

- The `team-knowledge` folder from the earlier tutorials, with the accepted decision `DEC-TT-0001`,
  the open question `Q-TT-0001`, the wiki pages, and the summary in `output/documents/`.
- Claude Code, started in the `team-knowledge` folder.

## Add the new material

Two months after the decision, the team measured again. The rule worked on most days, and failed
on the days when nobody ran the morning check.

1. Save these notes as `source/raw/2026-03-02-review-turnaround-follow-up.md`:

   ```markdown
   # Review turnaround: follow-up at the tooling sync

   - The platform team looked at the 52 pull requests merged in February 2026. The median wait for a
     first review was 7 hours. 8 pull requests waited more than 1 working day, and 7 of those 8 were
     opened on a day when nobody on the owning team ran the morning check.
   - The team agreed: a reviewer on duty, who rotates each week, gives every pull request its first
     review within 1 working day. The rotation covers every repository that the platform team owns.
     The owning team's morning check ends.
   ```

2. Run intake on the file:

   ```text
   /reasonry:maintain-source intake source/raw/2026-03-02-review-turnaround-follow-up.md
   ```

3. Read the intake plan. The measurement becomes evidence, and the new agreement becomes a
   decision. The plan also points at the accepted decision `DEC-TT-0001`: the new agreement ends
   the morning check that `DEC-TT-0001` relies on.
4. Approve the plan. If the agent offers to accept the new decision, tell it to keep the decision
   as a draft. If the agent asks whether to delete the notes, keep them.

Notice the two new documents:

```text
source/initiatives/team-tooling/evidence/EVID-TT-0002-review-turnaround-follow-up-february-2026.md
source/initiatives/team-tooling/decisions/DEC-TT-0002-reviewer-on-duty-rotation-replaces-the-morning-check.md
```

The knowledge base now holds two decisions on one subject. `DEC-TT-0001` is accepted, so it is
still the rule. `DEC-TT-0002` is a draft, so nobody has to follow it. Intake changed no status:
only you can make the new decision binding.

## See where the documents disagree

Before you replace a decision, look at what the knowledge base says on the subject. Research gives
you a map of the disagreement, and settles nothing.

1. Ask the agent to research the question:

   ```text
   /reasonry:research-topic team-tooling: Who gives a pull request its first review: the owning team or a reviewer on duty?
   ```

2. Confirm the question and the boundary that the agent states. The agent reads nothing before
   you confirm.
3. Read the brief. It lists one choice that the documents force, with the documents and the
   evidence on each side. The following excerpt is shortened:

   ```markdown
   #### Axis 1: Who runs the first-review mechanism — the owning team, or a weekly-rotating reviewer on duty?

   | | Branch A — owning team | Branch B — reviewer on duty |
   | - | -------- | -------- |
   | Documents | DEC-TT-0001 (accepted) | DEC-TT-0002 (draft) |
   | Evidence weight | One accepted decision, backed by EVID-TT-0001 (active). Currently binding. | One draft decision — not yet binding — backed by EVID-TT-0002 (active). |
   | What the evidence actually supports | EVID-TT-0001 motivates having a mechanism, not specifically the owning-team check. | EVID-TT-0002 shows that 7 of 8 missed-target PRs traced to a missed morning check. No rotation has been measured yet. |
   ```

4. When the agent offers to settle the choice, decline. You settle it in the following section.

Notice the last row. The agent doesn't say that the rotation works: it says that the evidence
shows where the morning check fails. The decision stays yours.

## Accept the decision that replaces the earlier one

You accept the new decision the same way as the first one. This time, the challenge gate has
something to find.

1. Ask the agent to accept the decision:

   ```text
   /reasonry:maintain-source accept DEC-TT-0002
   ```

2. Answer the findings. The agent brings them one at a time. Expect these two:
   - `DEC-TT-0002` conflicts with the accepted decision `DEC-TT-0001`. Answer that `DEC-TT-0002`
     replaces `DEC-TT-0001`.
   - The open question `Q-TT-0001` covers the same subject. Answer that `DEC-TT-0002` settles the
     question.

   For any other finding, choose Keep.
3. Give the final answer: accept.
4. Ask the agent to supersede the earlier decision:

   ```text
   Supersede DEC-TT-0001 with DEC-TT-0002.
   ```

   If the agent already proposed this step after your answers, approve its proposal.

5. Approve the preview, and then approve the cleanup of references. The agent lists the files that
   still state the earlier rule, such as the summary in `output/documents/`, and proposes a change
   for each one.

Open the earlier decision. It is still in its folder. Its status is `superseded`, it names its
replacement, and a banner says what changed:

```markdown
status: superseded
succeeded_by: ["DEC-TT-0002"]
---

> ⚠️ **Superseded by DEC-TT-0002** on 2026-11-17. The reviewer-on-duty rotation replaces the owning-team morning check as the mechanism for this decision's 1-working-day first-review target; the target itself carries over unchanged.
```

Open the new decision. Its status is `accepted`, the line `resolves: ["Q-TT-0001"]` records that it
answers the open question, and its `## Challenge` section records both findings with your answers:

```markdown
| Finding | Sources | Answer |
| --- | --- | --- |
| DEC-TT-0002 conflicts with DEC-TT-0001: ends the morning-check mechanism DEC-TT-0001 relies on | DEC-TT-0001 §Decision 2; DEC-TT-0002 §Decision 3, §Context | keep: DEC-TT-0002 replaces DEC-TT-0001; settled by superseding DEC-TT-0001 after acceptance |
| Q-TT-0001 open on the same ground | Q-TT-0001 | keep: already acknowledged in Alternatives Considered §2; resolved by this decision |

Outcome: accepted.
```

The open question now has the status `resolved`. Nothing was deleted: a person who reads the
knowledge base a year later can see the first rule, why it changed, and what replaced it.

## Find and update what the change left out of date

The agent updated the documents that pointed at the earlier decision. It didn't touch the wiki,
because only the wiki skill changes wiki pages. The pages still describe the morning check.

1. In a terminal, in the `team-knowledge` folder, run the check:

   ```bash
   npx -y @push-based/reasonry@2 check
   ```

   The check passes, and it counts warnings. The number depends on what the cleanup changed:

   ```text
   PASSED — 0 error(s), 8 warning(s)
   ```

2. Ask the agent for the two steps of the review pass that look for outdated conclusions:

   ```text
   /reasonry:sweep-corpus only drift in conclusions and stale wiki pages, for the initiative team-tooling
   ```

3. If the agent asks for the date of the previous pass, answer that this pass is the first one.
   Then confirm the scope that the agent states.
4. Read the plan. It is one numbered list, and each line names a file, the reason, and the change.
   In this knowledge base, the lines cover both wiki pages and the citations in the summary.
5. Approve the plan. The agent writes each wiki page again from its current sources, corrects the
   citations, and reports what it applied. The following excerpt is shortened:

   ```markdown
   1. `output/.../code-review-rules-for-new-joiners.md:16` — dropped the superseded DEC-TT-0001 citation from a current-state claim; DEC-TT-0002 alone now grounds it.
   8. `wiki/team-tooling/overview.md` — refreshed: rotation (DEC-TT-0002) now the settled mechanism, EVID-TT-0002 added, Q-TT-0001 shown resolved.
   9. `wiki/team-tooling/pull-request-review-sla.md` — refreshed: same source swap, plus removed the now-false "do not treat the rotation as adopted" instruction.
   ```

Notice line 9. The engine's warning said only that the page was older than its sources. The agent
read the page and found a sentence that told the reader the opposite of the current rule. A check
can tell that a page is out of date, and only a reader can tell that the page is wrong.

## Check and commit

The review pass ends with its own validation. Run the check yourself before you commit.

1. Run the check again:

   ```bash
   npx -y @push-based/reasonry@2 check
   ```

   If the check still warns that a piece of evidence links the superseded decision, ask the agent
   to repair the links, and run the check one more time:

   ```text
   The check warns that EVID-TT-0001 and EVID-TT-0002 link the superseded decision DEC-TT-0001.
   Point each of those links at DEC-TT-0002.
   ```

   The command ends with `PASSED — 0 error(s), 0 warning(s)`.

2. Stage the files, and commit them:

   ```bash
   git add -A && git commit -m "Replace the morning check with a reviewer on duty"
   ```

## What you built

You changed a rule without losing its history. The knowledge base holds the first decision, the
measurement that showed its weak point, the decision that replaced it, and your answers at the
moment of the change. The wiki pages and the summary state the current rule, and each of them
names the document that it comes from.

You also saw the three kinds of check at work. The engine counted what it can decide with
certainty: dates, statuses, and links. The agent read the pages and found the sentences that no
longer hold. You made every choice that changed what the team has to follow.

## Next steps

Continue with the guide for your next task:

- To run the whole review pass, in a session or on a schedule, see
  [Research a topic and run a review pass](../how-to/research-and-review.md).
- To refresh the wiki pages without a review pass, see
  [Refresh stale pages](../how-to/maintain-the-wiki.md#refresh-stale-pages).
- To retire a decision that nothing replaces, or to settle only a part of an open question, see
  [Work with documents](../how-to/work-with-documents.md).
- To learn how the document types and the statuses fit together, read
  [Concepts](../explanation/concepts.md).
- To learn what the agent did behind each step, see
  [What the agent does during a task](../explanation/what-the-agent-does.md).
