# Run a review pass

A review pass finds what automatic checks can't: decisions that sit open, documents that
contradict each other, evidence with no decision, and conclusions whose evidence changed. The
`sweep-corpus` skill runs the pass in one conversation. It finds and proposes, and nothing changes
until you approve it.

Run a pass on a regular schedule, such as weekly or monthly, and after a large change to the
knowledge base.

## Run the pass

1. Run the skill. To narrow the pass, add the steps, the initiatives, or a topic in plain words,
   such as "only open decisions" or "skip the wiki":

   ```text
   /kb-kit:sweep-corpus
   ```

2. Give the date of the previous pass. The agent uses the date to find what changed. If you
   don't have the date, the agent takes the last 30 days. On a first pass, the agent audits every
   binding piece of evidence and every binding decision.
3. Confirm the scope. The agent says which steps and initiatives the pass covers.
4. Answer the status questions, one at a time. Every proposal that changes a status, or that puts
   a draft decision on the record, is its own question with the sources and a recommendation.
5. Review the batch. Every other proposal arrives in one numbered list, each line with its reason,
   its sources, and the skill that applies it. Approve the list, strike lines by number, or change
   a line.
6. Read the result. The agent applies what you approved, rebuilds the graph, validates the
   workspace, and reports the outcome.

## What the pass covers

The pass has 7 steps, and each one can run alone:

1. **Open decisions.** Open questions and draft decisions, each with a proposed outcome: resolve,
   record, reject, or keep for a question, and accept, accept after changes, reject, or keep for a
   draft. The agent also checks whether the outside condition that an accepted decision waits on
   was met.
2. **Open reports.** Each open report, with a proposal to act on it, decline it, or keep it open.
3. **Contradictions and redundancy.** Documents in one initiative that contradict each other or
   say the same thing.
4. **Gaps in the graph.** Subjects with no governing document, such as evidence that agrees on an
   approach with no decision, and documents that are related and don't link to each other.
5. **Drift in conclusions.** Citations in `output/` that point to a document that no longer
   binds, and places that still state a figure or follow a rule that later evidence or a later
   decision replaced.
6. **Stale wiki pages.** Pages whose sources changed after the page was generated.
7. **Artifact candidates.** Rules, skills, subagents, or hooks that an agent could enforce, with
   the wording and the sources. You write each artifact with your own tool. The pass records
   which candidates you want.

## Read the result

The result arrives in the chat with these parts:

- The scope: the steps and initiatives that ran, and the ones that were skipped.
- Each question, your answer, and what the agent applied.
- The batch lines that you approved, struck, and changed.
- What the pass couldn't check, and why. A partial pass says so.
- The final validation, with the warnings that the pass's own changes created. For example, a
  page whose source the pass changed is stale after the pass.

To keep a record of the pass, ask the agent to save the result in `output/documents/`. Write down
the date of the pass: the next pass needs it.
