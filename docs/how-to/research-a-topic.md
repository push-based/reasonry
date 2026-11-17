# Research a topic

Research a topic before you decide on it, when the knowledge base holds documents that point in
different directions. The `research-topic` skill gives you a brief: a map of where the documents
disagree. You then settle each disagreement, one question at a time. The agent never picks a side
for you.

If the decision is already made, record it instead: see
[Record one document](record-and-accept-a-decision.md#record-one-document).

## Get the brief

1. Run the skill with the initiative and a question that a decision can answer:

   ```text
   /wikiphant:research-topic INITIATIVE: QUESTION
   ```

   Phrase the question as a choice, such as "Should fares use zones or one flat fare?" If you ask
   for a summary, the skill stops, because a summary isn't a decision.

2. Confirm the question and the boundary. The agent restates your question and says what the brief
   leaves out. The agent reads nothing before you confirm.

3. Read the brief, and start with the section "Tension axes". Each axis is one choice that the
   documents force on you. The following excerpt comes from a brief on wikiphant's test knowledge
   base, which belongs to a fictional tram operator. The excerpt is shortened:

   ```markdown
   #### Axis 1: Should the tram network price a trip by the zone it crosses, or charge one price regardless of distance?

   |  | Branch A — Zones | Branch B — Flat fare |
   | --- | --- | --- |
   | Documents | DEC-VT-0001 (accepted, 2026-02-10) | DEC-VT-0002 (accepted, 2026-06-18) |
   | Evidence weight | One active evidence document cited (EVID-VT-0002), showing outer trips average 6.2 km vs. 2.9 km inside the ring | No evidence document cited or linked. |

   **Discriminating situation:** A rider boards at an outer stop and crosses the ring. DEC-VT-0001
   charges 2.60 marks; DEC-VT-0002 charges 2.20 marks. A ticket machine can only be configured one way.
   ```

   The brief has three more sections:
   - **Inventory:** Every document that the agent read.
   - **Inherited and invented:** For each possible rule, the parts that a document already states,
     and the parts that you add yourself.
   - **Coverage:** What the agent left unread, and why.

   If the brief has no axes, the documents agree, and you can decide without a choice to make.

4. Say whether to keep the brief. The agent saves a brief that you keep as
   `source/raw/YYYY-MM-DD-TOPIC-brief.md`. Files in `source/raw/` aren't documents, so a saved brief
   changes no decision.

## Settle the choices

After the brief, the agent asks whether to settle the axes in the same conversation. To settle them
later, run the skill again with the path of the saved brief.

1. Answer one axis at a time. Each question gives the choice, the documents on each side, the cost
   of each option, and the agent's recommendation. You can settle an axis, defer it, or drop it with
   a reason.
2. Review the draft decisions that the agent writes from your answers.

Each draft is a proposal. To put a draft into force, see
[Accept a decision](record-and-accept-a-decision.md#accept-a-decision).

## Keep a disagreement visible

If the brief shows two documents that contradict each other, and you aren't ready to decide, ask
the agent to file a report. The next review pass brings the report back to you.

## How the agent finds the disagreements

The agent enters the knowledge base from several directions, limits how far it follows links, and
tests each pair of documents before it calls a difference a contradiction. For those steps and the
reasons for them, see
[Research: a map of a topic before you decide](../explanation/what-the-agent-does.md#research-a-map-of-a-topic-before-you-decide).
