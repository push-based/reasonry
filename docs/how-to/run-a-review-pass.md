# Run a review pass

A review pass finds what the automatic check can't: an open question that a decision already
answered, documents that contradict each other, evidence with no decision, and conclusions whose
evidence changed. The `sweep-corpus` skill runs the pass in one conversation. The agent proposes,
and nothing changes until you approve.

Run a pass on a regular schedule, such as weekly or monthly, and after a large change to the
knowledge base.

## Run the pass

1. Run the skill. To narrow the pass, add the steps, the initiatives, or a topic in plain words,
   such as "only open decisions" or "skip the wiki":

   ```text
   /wikiphant:sweep-corpus
   ```

2. Give the date of the previous pass. The agent uses the date to find what changed. If you don't
   have the date, the agent takes the last 30 days. On a first pass, the agent checks every binding
   decision and every binding piece of evidence.
3. Confirm the scope. The agent says which steps and which initiatives the pass covers.
4. Answer the questions, one at a time. Each question proposes one status change, with the
   documents behind it and a recommendation. The following finding comes from a pass over Wikiphant's
   test knowledge base, which belongs to a fictional tram operator. The agent proposes to mark the
   open question as resolved:

   ```markdown
   **1. Q-VT-0001 → `resolve`**
   - Resolved by: **DEC-VT-0003** (accepted, 2026-05-04).
   - Quote: DEC-VT-0003 § Decision — "Line 3 extends from Millbrook to Eastfield with 3 new stops over 2.4 km. Opening is planned for 2028... Line 1's extension to Northgate Heights comes next. Its route planning starts in 2028."
   ```

5. Review the plan. Every proposal that changes no status arrives in one numbered list. Each line
   has its reason, its sources, and the skill that applies it. Approve the list, strike lines by
   number, or change a line.
6. Read the result. The agent applies what you approved, validates the knowledge base, and reports
   what changed.

## Choose the steps

The pass has 7 steps. Each one can run alone: name it in step 1 of the preceding section.

1. **Open decisions:** Open questions and draft decisions, each with a proposed outcome. For an
   open question, the outcome is resolve, record, reject, or keep. For a draft decision, it's
   accept, accept after a named condition is met, reject, or keep.
2. **Open reports:** Each open report, with a proposal to act on it, decline it, or keep it open.
3. **Contradictions and redundancy:** Documents in one initiative that contradict each other or say
   the same thing.
4. **Gaps in the graph:** Subjects that no document governs, such as evidence that agrees on an
   approach with no decision. Also related documents that don't link to each other.
5. **Drift in conclusions:** Citations in `output/` of a document that is no longer in force, and
   places that still state a figure or follow a rule that a later document replaced.
6. **Stale wiki pages:** Pages whose sources changed after the page was written.
7. **Artifact candidates:** Rules, skills, subagents, or hooks that could enforce a decision. You
   write each one with your own tool, and the pass records which candidates you want.

For how the agent finds each of these, see
[The review pass: what an automatic check misses](../explanation/what-the-agent-does.md#the-review-pass-what-an-automatic-check-misses).

## Read the result

The result arrives in the chat with these parts:

- The scope: the steps and the initiatives that ran, and the ones that the pass skipped.
- Each question, your answer, and what the agent applied.
- The lines of the plan that you approved, struck, and changed.
- What the pass couldn't check, and why.
- The final validation, with the warnings that the pass's own changes caused. For example, a wiki
  page is stale after the pass changed one of its sources.

To keep a record of the pass, ask the agent to save the result in `output/documents/`. Write down
the date of the pass, because the following pass needs it.
