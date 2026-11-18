---
name: maintain-source
description: "Write and change source documents — decisions, open questions, evidence documents, reports, and an initiative's plan/ and context/ files. Four modes: intake (turn raw material into documents), create (write one document), transition (accept, reject, supersede, resolve, or close a document, and apply triage or consolidation outcomes), and remove (delete a document created in error). Use when recording a decision, processing a transcript or other raw material, changing a status, accepting a decision, closing a report, or deleting a mistaken document. NOT FOR: researching a topic before deciding (use research-topic); a health pass over the corpus — open decisions, contradictions, graph gaps, stale citations (use sweep-corpus); wiki pages (use maintain-knowledge)."
argument-hint: "Mode (intake / create / transition / remove) and its subject: a raw file path, a document type and topic, or a document ID"
---

# Maintain source

Writes and changes the documents under `source/`. Every change goes through a Wikiphant tool, and
the tools check what they can: frontmatter, IDs, statuses, tags, and body sections.

## Before you start

1. Call `get_skill` with `corpus-maintenance`. It names the tool for each change and the rules
   that hold for every change: what never to do and what to ask first.
2. Call `get_config`, with `initiative` when you know it. The answer holds the document types, their
   ID forms and folders, each type's statuses with the `live` flag, the required body sections, and
   the initiative's tag vocabulary. Read values from there, never from memory.
3. Read the workspace's `AGENTS.md` and the initiative's own `AGENTS.md`, in
   `source/initiatives/<slug>/`. They hold the local rules and the section "When you write", which
   governs every sentence this skill writes. The closer rule wins: an initiative's rule overrides
   the workspace's for that initiative.

## Modes

| Mode | Use it for | Reference |
| --- | --- | --- |
| **intake** | Raw material arrived: a transcript, notes, a PR, an article | [mode-intake.md](./references/modes/mode-intake.md) |
| **create** | Write one decision, open question, or evidence document | [mode-create.md](./references/modes/mode-create.md) |
| **transition** | Change a status: accept, reject, supersede, resolve, close a report. Apply a triage outcome or a consolidation plan from `sweep-corpus` | [mode-transition.md](./references/modes/mode-transition.md) |
| **remove** | Delete a document that should never have existed | [mode-remove.md](./references/modes/mode-remove.md) |

If the request doesn't name a mode, pick it from the table and say which one you picked. If two
fit, ask.

## Rules for every mode

- **Prefer the existing document.** Before you create one, run `search` on the concept and
  `list_documents` on the initiative's tags. Update, transition, or extend a document that already
  holds the decision, question, or evidence. Create only for a distinct one.
- **Evidence goes in an evidence document.** If a decision or open question leans on measurements,
  audits, or benchmarks longer than a short paragraph, write or link an evidence document instead.
- **Links.** `links` is a flat list of IDs for see-also and evidence. `succeeded_by`, `resolves`,
  and `refined_by` are top-level fields written on one document only, the one that asserts the
  relation. The other document gets no reverse field.
- **Talk to the person** as [conversation.md](./references/conversation.md) describes: one question
  at a time for anything that changes a status or makes a document binding, one batch for the
  rest.
- **Finish with** `rebuild_graph`, then `validate`. Done means `validate` reports no errors for
  what you touched.
- **Leave the wiki alone.** A change in `source/` doesn't trigger wiki work. `validate` warns about
  pages that fell behind, and `maintain-knowledge` refreshes them on request.

## References

| Folder | Holds | Read it when |
| --- | --- | --- |
| `references/modes/` | One file per mode | You run that mode |
| `references/body-guides/` | [decision.md](./references/body-guides/decision.md), [question.md](./references/body-guides/question.md), [evidence.md](./references/body-guides/evidence.md), [supporting-docs.md](./references/body-guides/supporting-docs.md), and the shared [register.md](./references/body-guides/register.md) | You write a document body |
| `references/lifecycle/` | [statuses.md](./references/lifecycle/statuses.md), [challenge-gate.md](./references/lifecycle/challenge-gate.md), [reference-hygiene.md](./references/lifecycle/reference-hygiene.md) | You change a status, accept a decision, or retire or delete a document |
| `references/` | [conversation.md](./references/conversation.md) and two briefs | Each mode names the file it needs |

The briefs are [brief-raw-intake-triager.md](./references/brief-raw-intake-triager.md) for intake
and [brief-document-self-consistency-reader.md](./references/brief-document-self-consistency-reader.md)
for the challenge gate. To run a brief, start a subagent with the brief's text and the inputs it
names. If the harness has no subagents, follow the brief yourself, and keep its read-only limit.
