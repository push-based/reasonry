# Wikiphant

![Wikiphant: a purple elephant with glasses reads a book, next to the name Wikiphant](docs/assets/wikiphant-banner.webp)

Wikiphant helps a team keep a record of its decisions that AI agents can maintain and rely on. Agents
draft the documents and look for problems in them. A person approves every decision.

The record answers three questions: what did you decide, on what evidence, and does that decision
still hold?

## Quick start

You need Claude Code, git, and Node.js 22.18 or later. For Codex, GitHub Copilot, Cursor, Gemini
CLI, OpenCode, and Kiro, see the [installation guide](docs/how-to/install-wikiphant.md).

1. Add the Wikiphant marketplace to Claude Code:

   ```bash
   claude plugin marketplace add push-based/wikiphant
   ```

2. Create a folder with a git repository in it, and go to the folder:

   ```bash
   mkdir team-kb && cd team-kb && git init
   ```

3. Create the knowledge base in the folder. Before the first release of `@wikiphant/cli` on npm,
   this command ends with a `404` error: first follow
   [Make the engine available](docs/how-to/install-wikiphant.md#make-the-engine-available).

   ```bash
   npx -y @wikiphant/cli@3 init
   ```

4. Install the plugin for the folder:

   ```bash
   claude plugin install wikiphant@wikiphant --scope project
   ```

5. Start Claude Code in the folder, and create your first project or topic:

   ```text
   /wikiphant:bootstrap-initiative
   ```

To go from here to an accepted decision with the same example data, follow the tutorial,
[Build your first knowledge base](docs/tutorials/first-knowledge-base.md).

## What a knowledge base holds

A Wikiphant knowledge base is a folder of Markdown files in git. You can read, compare, and search the
files without Wikiphant. Each file is one document. The following example is a decision from the
tutorial, with some fields and sections left out:

```markdown
---
id: ADR-TT-0001
title: "First review within 1 working day"
status: accepted
tags: ["topic/code-review","topic/working-agreements"]
owners: ["Platform team"]
links: ["EVID-TT-0001","RFC-TT-0001"]
---

# ADR-TT-0001: First review within 1 working day

## Decision

1. **A 1-working-day first-review target.** Every pull request gets a first review within 1 working day of being opened.
2. **The owning team checks each morning.** The team that owns the repository checks its open pull requests each morning to catch any approaching the target.

## Challenge

| Finding | Sources | Answer |
| --- | --- | --- |
| RFC-TT-0001 (reviewer-on-duty rotation) is open on the same ground | RFC-TT-0001 | keep: already named in Alternatives Considered as held open |

Outcome: accepted.
```

The `## Challenge` section records what the agent found when it tested the decision, and what the
person answered.

A knowledge base holds five kinds of document:

- **Decision:** One decision, the reason for it, and what it replaced. The file's ID starts with
  `ADR`, for architecture decision record.
- **Open question:** Something that the team hasn't settled. The ID starts with `RFC`, for request
  for comments.
- **Evidence:** A finding, a measurement, or a source that a decision can cite. The ID starts with
  `EVID`.
- **Report:** A note that something in the knowledge base looks wrong.
- **Wiki page:** A readable summary that the agent writes from the other documents.

Every document except a wiki page has a status, such as `draft`, `accepted`, or `superseded`. A
decision that is replaced stays in the knowledge base, marked as superseded, and names its
replacement. You can always trace why something changed.

For every term in one place, see the [glossary](docs/reference/glossary.md).

## How you work with it

You ask the agent for a task, and you approve what the agent proposes:

1. You give the agent raw material, such as meeting notes, an article, or a finding.
2. The agent proposes which documents to create. You approve the plan, and the agent writes them.
3. Before a decision takes effect, the agent challenges it: it looks for earlier reversals,
   outdated evidence, open questions, and contradictions with other decisions.
4. You answer each finding, and then accept or reject the decision. Your answers stay in the
   document.
5. On a regular schedule, you run a review pass. The agent looks for contradictions, gaps, and
   conclusions whose evidence changed, and proposes fixes.

Agents that work in other repositories can search and read the knowledge base, and report a
problem. They can't change it.

Wikiphant has two parts. The Wikiphant plugin gives your AI coding tool the procedures, which are called
skills. The Wikiphant engine checks the files and serves them to the AI coding tool. The plugin
starts the engine.

For what the agent does behind each step, see
[What the agent does during a task](docs/explanation/what-the-agent-does.md).

## Do a task

Each task has a skill, which runs as `/wikiphant:SKILL_NAME`, and a guide that describes the task from
your side. The following table lists the tasks that come up most often:

| What you want to do                                    | Skill or command               | Guide                                                                       |
| ------------------------------------------------------ | ------------------------------ | --------------------------------------------------------------------------- |
| Start a project or topic                               | `/wikiphant:bootstrap-initiative` | [Start an initiative](docs/how-to/start-an-initiative.md)                   |
| Turn notes, a transcript, or an article into documents | `/wikiphant:maintain-source`      | [Add raw material](docs/how-to/add-raw-material.md)                         |
| Write, accept, replace, or remove a decision           | `/wikiphant:maintain-source`      | [Record and accept a decision](docs/how-to/record-and-accept-a-decision.md) |
| Map what a topic needs you to decide                   | `/wikiphant:research-topic`       | [Research a topic](docs/how-to/research-a-topic.md)                         |
| Find contradictions, gaps, and outdated conclusions    | `/wikiphant:sweep-corpus`         | [Run a review pass](docs/how-to/run-a-review-pass.md)                       |
| Write or refresh the wiki pages                        | `/wikiphant:maintain-knowledge`   | [Maintain the wiki](docs/how-to/maintain-the-wiki.md)                       |
| Check the files before a commit                        | `wikiphant check`               | [Check a knowledge base](docs/how-to/check-a-knowledge-base.md)             |

If something doesn't work, see [Troubleshoot Wikiphant](docs/how-to/troubleshoot.md). For every guide
and reference page, see the [documentation index](docs/README.md).

## Other ways to start

The quick start creates a knowledge base. If your situation differs, start here:

- **Your team already has a knowledge base.** Clone it, follow steps 1 and 4 of the
  [quick start](#quick-start) in the clone, and then pick your task in [Do a task](#do-a-task).
- **You have a knowledge base from before Wikiphant.** Follow
  [Migrate a knowledge base to Wikiphant engine 3](docs/how-to/migrate-a-knowledge-base.md).
- **You want an agent in another repository to use the knowledge base.** Follow
  [Connect a consumer repository](docs/how-to/connect-a-consumer-repository.md).
- **You want to change Wikiphant itself.** Read [Contributing to Wikiphant](CONTRIBUTING.md).

## Why Wikiphant is built this way

Agents make a wiki cheap to write. They don't tell you whether the wiki is still true, and
automatic checks can't either, because a check reads the form of a document and not what it says.
During the development of Wikiphant, one changed decision left 7 other documents out of date for a
week, and the validator reported all of them as clean.

Wikiphant answers one question: what did the team decide, and does that decision still hold? A person
approves a decision before it takes effect, and the files stay plain Markdown in git. For the
comparison with other tools and the reasoning behind each design choice, see
[Why Wikiphant is built this way](docs/explanation/why-wikiphant-is-built-this-way.md).

## Repository layout

The repository has three parts:

- `packages/`: the Wikiphant engine, in five packages: `core`, `host`, `mcp`, `cli`, and
  `test-utils`.
- `plugins/wikiphant/`: the plugin. `skills/` holds the 6 skills and the briefs they hand to subagents,
  `bin/wikiphant-skills.mjs` is the installer for other harnesses, and `.mcp.json` starts the engine.
- `evals/workspace/`: a knowledge base with a fictional corpus that the evals run in.

`docs/` holds the documentation for people who use Wikiphant, and `website/` renders it as a
Docusaurus site. The marketplace file
`.claude-plugin/marketplace.json` lists the plugin. To change the engine or the plugin, see
[`CONTRIBUTING.md`](CONTRIBUTING.md). For how the engine, the plugin, and a workspace divide the
work, see [`ARCHITECTURE.md`](ARCHITECTURE.md).

## License

Wikiphant is released under the [MIT License](LICENSE).
