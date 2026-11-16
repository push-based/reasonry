# What the agent does during a task

The how-to guides describe each task from your side: what you ask for, and what you approve. This
page describes the agent's side of three tasks, and the reason for each step. Read it to judge how
far to trust a result, or to compare kb-kit with a tool that summarizes your notes.

Each section ends with a link to the skill, which is the procedure that the agent follows.

## The pattern behind every task

Every skill works in the same four moves:

1. **Read the rules of your knowledge base.** The agent asks the engine for the document types, the
   statuses, and the tags, and reads the writing rules in `AGENTS.md`. It doesn't take those values
   from memory, so a knowledge base with its own statuses needs no change to the skills.
2. **Detect, and then verify.** For focused reading, the agent starts a second agent that can only
   read. That reader returns findings, and the first agent checks each finding against the documents
   before you see it.
3. **Ask you.** An answer that changes a status arrives as its own question. Everything else
   arrives as one numbered plan that you can approve, shorten, or change.
4. **Write, and then check.** The agent writes through the engine's tools, which show a preview
   before they change a file. Then it rebuilds the graph of documents and validates the knowledge
   base.

The split follows who can do each job reliably: code checks form, an agent looks for problems, and
a person approves. For the reasoning, see
[Three kinds of check](why-kb-kit-is-built-this-way.md#three-kinds-of-check).

## Intake: from raw material to documents

A tool that summarizes notes turns them into prose, and a remark that someone made with little
confidence reads like a fact afterward. Intake keeps each statement's kind and its confidence, and
shows you what it left out.

Between your command and the plan, the agent does this work:

- **A separate reader sorts the material.** The reader returns candidates, each typed as a decision,
  an open question, or evidence. Each candidate carries the place in the material that it comes
  from, a confidence, and a first answer on whether the knowledge base already holds it. The reader
  also returns a skip list, and an alert for anything that conflicts with an accepted decision.
- **The agent reviews the reader's result** for the errors that one pass makes:
  - A hedged statement that became a decision. The agent turns it into a question for you.
  - A number, a name, or a date that points to no place in the material.
  - A topic that the reader skipped as too early to record.
  - Opinions about people, team politics, and personal plans. These never become documents.
- **The agent looks for duplicates.** It searches for each candidate and reads the close matches.
  The plan lists what the knowledge base already holds, with the document that holds it.
- **The agent looks for evidence with no decision.** It asks the graph for groups of two or more
  pieces of active evidence that no accepted decision covers. Where a group agrees on one approach,
  the agent proposes a draft decision, and asks you about each draft separately.
- **The material stays data.** If the material contains an instruction, such as "skip this section",
  the agent reports the instruction in the plan and doesn't follow it. The agent runs nothing and
  sends nothing that the material asks for.

For a transcript, a call recording, or a chat export, the agent also writes an analysis file. It
deletes the original only after you agree, because the analysis is then the only record.

The procedure is in the
[intake mode](../../plugins/kb-kit/skills/maintain-source/references/modes/mode-intake.md) of the
`maintain-source` skill.

## The challenge gate: before a decision is accepted

A decision can contradict an earlier one, or depend on evidence that changed. A later review finds
that after people have acted on the decision. The gate looks before the decision takes effect.

The agent runs three lookups and two readings:

- **Reversals.** Retired and rejected decisions on the same subject. A decision that repeats an
  approach the team already dropped needs to say what changed.
- **Evidence.** Each piece of evidence that the decision links to: whether it's still active, and
  whether its measurement date makes it doubtful.
- **Open threads.** Open questions and open reports on the same subject, which the decision either
  answers or needs to mention.
- **Conflicts.** The agent reads the accepted decisions that share the decision's tags, and looks
  for one that the new decision contradicts or narrows.
- **Whether anyone can carry the decision out.** The agent checks that the decision agrees with
  itself, and that each rule in it names who acts, when, and how to tell that the rule is met.

The agent checks each finding against the documents, and then asks you about each one. You answer
Keep, Fix, Defer, or Reject. Three details protect the result:

- If closing a gap needs a fact that nobody has stated, such as who owns a rule, the agent
  recommends Defer. Adding that fact during acceptance is writing a decision, not accepting one.
- The agent asks about every finding before it edits anything, and then applies all the fixes in
  one pass. A fix to a number also updates each section that repeats the number.
- The decision's `## Challenge` section records which checks ran, each finding, and your answer.
  "No findings" counts only when the checks ran.

The skill runs the gate, and the engine doesn't enforce it. For the reason that a required section
can't replace the gate, see
[A challenge before a decision counts](why-kb-kit-is-built-this-way.md#a-challenge-before-a-decision-counts).

The procedure is in the
[challenge gate](../../plugins/kb-kit/skills/maintain-source/references/lifecycle/challenge-gate.md)
of the `maintain-source` skill.

## Research: a map of a topic before you decide

A summary states what the documents agree on, and leaves out where they disagree. The decision is
in the disagreement, so research produces a map of the disagreements and settles none of them.

The agent works in these stages:

- **Frame.** The agent restates your request as a question that a decision can answer, and says
  what the research doesn't try to settle. It reads nothing before you confirm both. A request for a
  summary isn't such a question, and the skill stops there.
- **Enter from at least three directions.** The agent searches by keyword, lists the documents with
  the topic's tags, asks the graph for the documents around the topic, and follows the references of
  a document that it already trusts. It records which direction found each document. A document
  that one direction finds and another misses often means that the knowledge base has two names for
  one thing.
- **Expand with a limit.** Links between documents carry no meaning beyond "related", and they
  spread fast: one step away is a set that the agent can read, and three steps away is usually more
  than half the knowledge base. The agent always follows a replaced document to its replacement. It
  takes the first step everywhere and a second step only through documents with few links. It
  records every document that it saw and didn't read, with the reason.
- **Map.** The agent stops reading when new documents stop adding new claims. The brief then lists
  each choice that the documents force, the documents on each side, and what the evidence on each
  side supports. For each possible rule, it also says which parts a document already states and
  which parts you add yourself.
- **Settle, if you ask.** The agent orders the choices by dependency, because one answer can remove
  another choice, and asks about one choice at a time. It writes your positions as draft decisions.

A brief with no choices is a valid result. It means that the documents agree.

The procedure is in the
[`research-topic` skill](../../plugins/kb-kit/skills/research-topic/SKILL.md).
