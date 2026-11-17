# Conversation with the person

Every Wikiphant skill talks to the person the same way when it needs a decision. This file is the one
place that order lives. `maintain-source`, `research-topic`, `sweep-corpus`, `maintain-knowledge`,
`bootstrap-initiative`, and `migrate-initiative` all follow it.

Talk to the person in the language they write in.

## Two forms

The form follows what the answer does.

| The answer… | Form | Examples |
| --- | --- | --- |
| Changes a status, or makes a document binding | **One question at a time** | Accepting or rejecting a decision, each finding of the challenge gate, a draft decision written from evidence, each axis of `research-topic`, a triage outcome, retiring a document, removing a source document |
| Changes nothing that binds | **One batch, with lines to strike** | An intake plan, links to add, synthesis candidates, wiki pages to refresh, migration answers |

When one run holds both kinds, ask the one-at-a-time questions first. A status change can make a
batch line moot. The exception is a question that rests on what the batch approves: ask it after the
batch. Intake's draft decisions from evidence are this case, because a draft can cite evidence
documents that the intake plan creates.

## One question at a time

Each question stands on its own. The person might answer it a day later, without the earlier
messages in view. A question carries:

1. **The subject:** the document ID and title, or the finding in one sentence.
2. **The context:** what you found and why it matters, in two or three sentences.
3. **The sources:** the IDs and sections the finding rests on, with the `(<doc_type>, <status>)` of
   each source that doesn't bind ([statuses.md](./lifecycle/statuses.md)), such as a draft decision.
4. **The options**, usually 2 to 4, each with what happens after it.
5. **Your recommendation**, first among the options, with its reason in one sentence.

Ask, then wait. Don't act on a question that has no answer, and don't fold an unanswered question
into the next one. If the harness has a tool for asking questions, use it.

## One batch

Show the whole plan as a numbered list, one action per line, each with its reason and sources.
Ask the person to approve it, strike lines by number, or change a line. Apply what's left, then
report what you applied and what was struck.

## After the answers

Record each answer where it belongs: a `## Challenge` section for the gate, the document body for
a decision, the intake tracking file for an intake plan. Then report in the chat what changed. Git
records the change itself, so there's no separate log to write.
