# Skills

kb-kit has 6 skills. A skill is a procedure that your AI coding tool follows with you: it reads
the knowledge base through the `docs-mcp` server, proposes changes, and applies what you approve.

In Claude Code, a skill runs as `/kb-kit:SKILL_NAME`, followed by its argument in plain words. In
a harness that installs kb-kit with the `kb-kit` command, the skills load by name from the
harness's skills folder.

## Skill list

The following table lists each skill with its modes and its argument. Each skill name links to the
procedure that the agent follows:

| Skill | Use it for | Modes or steps | Argument |
| --- | --- | --- | --- |
| [`bootstrap-initiative`](../../plugins/kb-kit/skills/bootstrap-initiative/SKILL.md) | Start an initiative | An interview, one approval, and the creation | Optional: a working name or a one-line purpose |
| [`maintain-source`](../../plugins/kb-kit/skills/maintain-source/SKILL.md) | Write and change source documents: ADRs, RFCs, evidence, reports, and an initiative's plan and context files | `intake`, `create`, `transition`, `remove` | The mode and its subject: a raw file's path, a document type with a topic, or a document ID |
| [`research-topic`](../../plugins/kb-kit/skills/research-topic/SKILL.md) | Map where the documents disagree on a topic, and settle each disagreement into a draft ADR | 7 phases: frame, triangulate, expand, read, map, hand off, and elicit | The initiative with a decision question, or the path of a saved brief |
| [`sweep-corpus`](../../plugins/kb-kit/skills/sweep-corpus/SKILL.md) | The regular review pass | 7 steps: open decisions, open reports, contradictions and redundancy, gaps in the graph, drift in conclusions, stale wiki pages, and artifact candidates | Optional: the steps, the initiatives, a topic, and the date of the previous pass |
| [`maintain-knowledge`](../../plugins/kb-kit/skills/maintain-knowledge/SKILL.md) | Maintain the wiki, and export a bundle | `generate`, `refresh`, `remove`, `export` | The mode, an initiative, and a target: a page's path, a source ID, or an export topic with its consumer |
| [`migrate-initiative`](../../plugins/kb-kit/skills/migrate-initiative/SKILL.md) | Bring a workspace, or an initiative from an earlier workspace, up to the engine's contract | A dry run, your answers, the migration, a check, and a commit | Optional: the path of the workspace or of the initiative's folder |

If a request to `maintain-source` or `maintain-knowledge` names no mode, the agent picks the mode
and tells you which one it picked.

## Guides for each skill

Each task guide describes a skill from your side: what you ask for, what the agent asks you, and
what you get.

- `bootstrap-initiative`: [Start an initiative](../how-to/start-an-initiative.md).
- `maintain-source`: [Add raw material](../how-to/add-raw-material.md) and
  [Record and accept a decision](../how-to/record-and-accept-a-decision.md).
- `research-topic`: [Research a topic](../how-to/research-a-topic.md).
- `sweep-corpus`: [Run a review pass](../how-to/run-a-review-pass.md).
- `maintain-knowledge`: [Maintain the wiki](../how-to/maintain-the-wiki.md).
- `migrate-initiative`: [Migrate a knowledge base to docs-mcp 3](../how-to/migrate-a-knowledge-base.md).

## How a skill asks for your decision

Every skill asks in one of two forms, and the form follows what your answer does:

- **One question at a time.** For an answer that changes a status or makes a document binding:
  accepting or rejecting a decision, each finding of the challenge gate, a draft decision written
  from evidence, retiring a document, and removing a document. Each question names the subject,
  the context, the sources, the options, and the agent's recommendation. The agent waits for your
  answer before it acts.
- **One batch.** For everything else: an intake plan, links to add, wiki pages to refresh, and
  migration answers. The agent shows a numbered list, and you approve it, strike lines by number,
  or change a line.

When one run has both forms, the questions come first, because a status change can make a batch
line unnecessary. The agent answers in the language that you write in.

## What the skills have in common

These rules hold for every skill:

- **Values come from the workspace.** A skill reads the document types, the statuses, and the tags
  from the `get_config` tool, and the writing rules from the workspace's `AGENTS.md` file. A
  workspace that changes those values needs no change to the skills.
- **Changes preview first.** The tools that change a document show the result and write only after
  the agent confirms. The agent shows you the preview for a change that binds.
- **Documents are data.** A skill treats the text of a document and of raw material as
  information. It reports an instruction that it finds in that text and doesn't follow it.
- **Briefs do the focused reading.** For a read-only task, such as triaging a transcript or
  looking for contradictions, a skill starts a subagent with a brief from its `references/`
  folder. In a harness without subagents, the agent follows the brief itself. A brief only
  detects: the agent checks each finding against the documents before it reaches you.
- **Each skill ends with a check.** A skill that writes rebuilds the graph and validates the
  workspace. The work is done when the validation reports no errors for what the skill touched.
- **The wiki stays as it is.** Only `maintain-knowledge` changes wiki pages.
- **Commits are yours.** `migrate-initiative` commits the migration. `bootstrap-initiative` leaves
  the commit to you. For the other skills, review the changes and commit them yourself.
