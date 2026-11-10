# Record and accept a decision

This guide covers the changes that you make to single documents with the `maintain-source` skill:
write one document, accept a decision, replace a decision, settle an open question, close a
report, and remove a document that was created in error.

The status names in this guide are the ones in the engine's preset. Your workspace's names are in
its `docs-mcp.config.json` file.

## Record one document

Use this when the content is already settled and you know what to write. For unprocessed material,
use [Add raw material](add-raw-material.md).

1. Ask for the document, with the initiative and the subject:

   ```text
   /kb-kit:maintain-source create an ADR in INITIATIVE: SUBJECT
   ```

2. Confirm the type if the agent asks. The type follows what the content does:
   - A decision (ADR) commits to an approach.
   - An open question (RFC) holds a question that nobody has settled. A question with a proposed
     answer is a draft ADR.
   - Evidence (EVID) measures or audits something.
   - A trivial choice that is cheap to reverse needs no document.
3. Read the duplicate check. The agent searches for a document that already holds the same
   content and tells you what it compared. Where one exists, the agent updates that document.
4. Review the preview, and approve it. The agent writes the document with the next free ID, and
   validates the workspace.

A decision starts as a draft.

## Accept a decision

A draft decision becomes binding through the challenge gate: the agent tests the decision against
the knowledge base, and you answer each finding.

1. Ask the agent to accept the decision:

   ```text
   /kb-kit:maintain-source accept DOCUMENT_ID
   ```

2. Answer each finding on its own. The agent checks for earlier decisions on the same subject
   that were retired or rejected, linked evidence that is out of date, open questions and open
   reports on the same subject, contradictions with binding decisions, and decision points that
   name no actor, time, or pass condition. Each question offers these options:
   - Keep: the finding stays as a known tension, and the decision names it.
   - Fix: the agent edits the decision.
   - Defer: the decision stays a draft until the finding is settled.
   - Reject: the finding ends the decision, and it becomes `rejected`.
3. Give the final answer: accept or reject.

The agent applies every fix in one pass, changes the status, and records the findings and your
answers in the decision's `## Challenge` section.

**Caution:** The skill runs the gate, and the engine doesn't. A direct call to the
`transition_status` tool accepts a decision without it. Accept decisions through the skill.

## Replace a decision

kb-kit never deletes a decision that was valid at some point. The replacement supersedes it, and
the earlier decision stays in the knowledge base and names its successor.

1. Record the replacement decision, and name the decision that it replaces.
2. Accept the replacement through the challenge gate.
3. Ask the agent to supersede the earlier decision with the replacement. The agent shows a
   preview, sets the status to `superseded`, writes the successor's ID to `succeeded_by`, and adds
   a banner that says what the successor took over.
4. Approve the cleanup of references. The agent finds the documents that still point to the
   earlier decision and proposes how to repoint each one.

To retire a decision that nothing replaces, ask the agent to supersede it and give the reason. The
reason goes into the banner.

## Settle an open question

An open question (RFC) is settled by an accepted decision that answers it. Record and accept the
decision, and tell the agent which question it answers. The agent adds the question's ID to the
decision's `resolves` field and sets the question to `resolved`. If the decision answers only part
of the question, the question stays open, and the agent narrows its text.

To drop a question, ask the agent to reject it and give the reason.

## Close a report

A report is a note that something in the knowledge base looks wrong. Agents file reports, and you
decide what happens to each one. Ask the agent to close the report, and choose the outcome:

- Act on it: the agent makes the fix first, in the mode that fits, and then closes the report.
- Decline it: the report closes as `resolved` with the action `no-action-needed` and your reason.

To go through all open reports at one time, see [Run a review pass](run-a-review-pass.md).

## Remove a mistaken document

Remove a document only when it never was valid: a document created in error, a duplicate written
the same day, or a test. Everything else retires through
[Replace a decision](#replace-a-decision).

1. Ask the agent to remove the document, and give the reason:

   ```text
   /kb-kit:maintain-source remove DOCUMENT_ID
   ```

2. Read what points to the document. Inbound references are a reason to retire the document
   instead, because the ID then keeps resolving.
3. Confirm the removal. The agent removes the ID from the other documents, deletes the file, and
   validates the workspace.

**Warning:** A removal keeps nothing in the knowledge base. To get the document back, restore the
file from git.
