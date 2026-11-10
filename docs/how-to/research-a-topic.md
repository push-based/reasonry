# Research a topic

Research a topic before you decide on it, when the knowledge base holds material that points in
different directions. The `research-topic` skill produces a brief that maps where the documents
disagree, and then works each disagreement into a decision with you. The skill never settles a
disagreement for you.

Use [Record one document](record-and-accept-a-decision.md#record-one-document) instead when the
decision is already made.

## Map the topic

1. Run the skill with the initiative and a question that a decision can answer:

   ```text
   /kb-kit:research-topic INITIATIVE: QUESTION
   ```

   Phrase the question as a choice, such as "How many times does a failed job retry?" A request
   for a summary isn't a decision question, and the skill stops there.
2. Confirm the question and the boundary. The agent restates the question, names the initiative,
   and states what the brief doesn't try to settle. The agent reads nothing before you confirm.
3. Read the brief. The agent enters the knowledge base from at least 3 directions, reads the
   documents that it finds, and presents these sections:
   - The inventory: every document that the research read.
   - The tension axes: each choice that the documents force, both branches, the documents on each
     side, and what each side's evidence supports.
   - Inherited and invented: which parts of a possible rule a source already states, and which
     parts you add yourself.
   - Coverage: what the research read and what it left out, with the reason.

   A brief with no axes is a valid result. It says that the documents agree, and that you can
   decide without a choice to make.
4. Say whether to keep the brief. If you keep it, the agent saves it as
   `source/raw/YYYY-MM-DD-TOPIC-brief.md`. Files in `source/raw/` aren't documents, so saving the
   brief changes nothing that binds.

## Settle the axes

After the brief, choose whether to settle the axes in the same conversation or stop. To settle
them later, run the skill again with the path of the saved brief.

1. Review the order. The agent orders the axes by dependency, because an answer to one axis can
   remove another, and shows you the order with its reasoning.
2. Answer one axis at a time. Each question gives the choice, the sources on each side, the cost
   of each branch, and the agent's recommendation. You can settle an axis, defer it, or retire it
   with a reason.
3. Review the draft decisions. The agent writes the draft ADRs that record the positions you
   settled, and validates the workspace.

Each draft is a proposal. To make one binding, see
[Accept a decision](record-and-accept-a-decision.md#accept-a-decision).

## Track a tension that you leave open

If the research finds two documents that contradict each other and no decision is about to settle
them, ask the agent to file a report. The report keeps the contradiction visible, and the next
review pass brings it back to you.
