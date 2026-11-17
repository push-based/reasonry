# Record and accept a decision

This guide covers the changes that you make to one document at a time with the `maintain-source`
skill: write a document, accept a decision, replace a decision, settle an open question, close a
report, and remove a document that was created in error.

The status names in this guide are the ones in the engine's preset. If your knowledge base renamed
them, its names are in the `wikiphant.config.json` file.

## Record one document

Record one document when the content is settled and you know what to write. For material that
nobody has sorted yet, use [Add raw material](add-raw-material.md).

1. Ask for the document, with the initiative and the subject:

   ```text
   /wikiphant:maintain-source create an ADR in INITIATIVE: SUBJECT
   ```

2. If the agent asks, confirm the type. The type follows what the content does:
   - A decision (ADR) commits to an approach.
   - An open question (RFC) holds a question that nobody has settled. A question with a proposed
     answer is a draft decision, not an open question.
   - Evidence (EVID) measures or audits something.
   - A small choice that is cheap to reverse needs no document.
3. Read what the agent found on the same subject. If a document already holds the content, the
   agent updates that document and creates nothing.
4. Review the preview, and approve it. The agent writes the document with the next free ID.

A new decision is a draft: it records a proposal, and nobody has to follow it.

## Accept a decision

A draft decision takes effect when you accept it. Before that, the agent tests the decision against
the knowledge base, and you answer each finding. Wikiphant calls this the challenge gate.

1. Ask the agent to accept the decision:

   ```text
   /wikiphant:maintain-source accept DOCUMENT_ID
   ```

2. Answer each finding. A finding is something that argues against the decision as written, such as
   an earlier decision that the team dropped, evidence that is out of date, or an open question on
   the same subject. Each finding arrives as its own question with these options:
   - Keep: the finding stays as a known tension, and the decision mentions it.
   - Fix: the agent edits the decision.
   - Defer: the decision stays a draft until the finding is settled.
   - Reject: the finding ends the decision, and its status becomes `rejected`.
3. Give the final answer. The following question comes from a run of the
   [tutorial](../tutorials/first-knowledge-base.md), shortened:

   ```markdown
   **Subject:** ADR-TT-0001 — First review within 1 working day

   **Sources:** EVID-TT-0001 (evidence, active), RFC-TT-0001 (rfc, open)

   **Options:**
   1. **Accept** — move ADR-TT-0001 to `accepted`.
   2. **Defer** — keep it in `draft` pending something unsettled.
   3. **Reject** — decline it.
   ```

The agent applies the fixes, changes the status, and records the outcome in the decision's
`## Challenge` section:

```markdown
## Challenge

| Finding | Sources | Answer |
| --- | --- | --- |
| RFC-TT-0001 (reviewer-on-duty rotation) is open on the same ground | RFC-TT-0001 | keep: already named in Alternatives Considered as held open |

Outcome: accepted.
```

**Caution:** The skill runs the challenge gate, and the engine doesn't. A direct call to the
`transition_status` tool accepts a decision without the gate. Accept decisions through the skill.

For the checks that the agent runs and the reason for each one, see
[The challenge gate: before a decision is accepted](../explanation/what-the-agent-does.md#the-challenge-gate-before-a-decision-is-accepted).

## Replace a decision

Wikiphant never deletes a decision that was valid at some point. The new decision replaces it, and the
earlier decision stays in the knowledge base with the status `superseded` and the ID of its
replacement.

1. Record the new decision, and name the decision that it replaces.
2. Accept the new decision, as described in [Accept a decision](#accept-a-decision).
3. Ask the agent to supersede the earlier decision with the new one. The agent shows a preview.
   After you approve, the earlier decision gets the status `superseded`, the new decision's ID in
   its `succeeded_by` field, and a banner that says what the new decision took over.
4. Approve the cleanup of references. The agent lists the documents that still point to the earlier
   decision, and proposes a change for each one.

To retire a decision that nothing replaces, ask the agent to supersede it, and give the reason. The
reason goes into the banner.

## Settle an open question

An accepted decision settles an open question (RFC). Record and accept the decision, and tell the
agent which question it answers. The agent adds the question's ID to the decision's `resolves`
field and sets the question's status to `resolved`. If the decision answers only part of the
question, the question stays open, and the agent narrows its text.

To drop a question without an answer, ask the agent to reject it, and give the reason.

## Close a report

A report is a note that something in the knowledge base looks wrong. Agents file reports, and you
decide what happens to each one. Ask the agent to close the report, and choose the outcome:

- Act on it: the agent makes the fix first, and then closes the report.
- Decline it: the report closes as `resolved`, with the action `no-action-needed` and your reason.

To go through all open reports in one conversation, see [Run a review pass](run-a-review-pass.md).

## Remove a mistaken document

Remove a document only if it was never valid: a document created in error, a duplicate written the
same day, or a test. Every other document retires through
[Replace a decision](#replace-a-decision).

1. Ask the agent to remove the document, and give the reason:

   ```text
   /wikiphant:maintain-source remove DOCUMENT_ID
   ```

2. Read the list of documents that point to the document. If other documents point to it, retire
   the document instead, because its ID then stays valid in those documents.
3. Confirm the removal. The agent removes the ID from the other documents and deletes the file.

**Warning:** A removal keeps nothing in the knowledge base. To get the document back, restore the
file from git.
