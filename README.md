# kb-kit

kb-kit helps a team keep a record of its decisions that AI agents can maintain and rely on. Agents
draft the documents and look for problems in them. A person decides which decisions count.

The record answers three questions: what did you decide, on what evidence, and does that decision
still hold?

## Start here

Choose the path that fits you. If you aren't sure, take the first one.

- **You're new to kb-kit.** Read [How kb-kit works](#how-kb-kit-works) on this page. Then follow
  the tutorial, [Build your first knowledge base](docs/tutorials/first-knowledge-base.md), which
  takes you from an empty folder to an accepted decision.
- **You have a knowledge base from before kb-kit.** Follow
  [Migrate a knowledge base to docs-mcp 3](docs/how-to/migrate-a-knowledge-base.md). The
  `/kb-kit:migrate-initiative` skill converts the knowledge base and asks you what it can't
  settle.
- **You joined a team that has a knowledge base.** [Install kb-kit](#install-kb-kit), and then
  pick your task in [Do a task](#do-a-task).
- **You want an agent in another repository to use the knowledge base.** Follow
  [Connect a consumer repository](docs/how-to/connect-a-consumer-repository.md).
- **You want to change kb-kit itself.** Read [Contributing to kb-kit](CONTRIBUTING.md).

For every guide and reference page, see the [documentation index](docs/README.md).

## How kb-kit works

Agents make a wiki cheap to write. They don't tell you whether the wiki is still true.

Automatic checks can't tell you either, because they look at the form of a document and not at what
it says. During the development of kb-kit, one changed decision left 7 other documents out of date
for a week, and the validator reported all of them as clean.

kb-kit addresses that problem with a record that a person rules on and that agents keep in order.

### What's in a knowledge base

A kb-kit knowledge base is a folder of Markdown files in git, so you can read, compare, and search
the files without kb-kit. Each file is one of these kinds of document:

- **Decision.** One decision, the reason for it, and what it replaced. This format is known as an
  architecture decision record (ADR).
- **Open question.** Something the team hasn't settled, written as a request for comments (RFC).
- **Evidence.** A finding, a measurement, or a source that a decision can rest on.
- **Report.** A note that something in the knowledge base looks wrong.
- **Wiki page.** A readable summary, written from the other documents in Open Knowledge Format.

Everything except a wiki page has a status, such as `draft`, `accepted`, or `superseded`. When a
decision is replaced, the old one stays in the knowledge base, marked as superseded, and names its
replacement, so you can trace why something changed.

### The working cycle

kb-kit has two parts. The docs-mcp engine checks the files and serves them to AI tools through the
Model Context Protocol (MCP), a standard way for AI tools to call outside programs. The kb-kit
plugin gives your AI coding tool the procedures for working with the knowledge base.

A typical cycle looks like this:

1. You give the agent raw material, such as meeting notes, an article, or a finding.
2. The agent proposes which documents to create, and you approve the plan.
3. The agent writes the documents. Each change shows a preview first.
4. Before a decision takes effect, the agent challenges it. The agent looks for earlier reversals,
   outdated evidence, unresolved questions, and contradictions with other decisions.
5. You rule on each finding, then accept or reject the decision. The outcome stays in the document.
6. Agents working in other projects connect to a separate server, where they can search and read
   the documents and report a problem.
7. Periodically, you run a review pass. The agent looks for contradictions, gaps, and conclusions
   whose evidence has changed, and proposes fixes for you to approve.

## Install kb-kit

Claude Code installs kb-kit as a plugin. To install kb-kit for one knowledge base, add this
repository as a marketplace, and then install the plugin with project scope in the knowledge
base's folder:

```bash
claude plugin marketplace add push-based/kb-kit
```

```bash
claude plugin install kb-kit@kb-kit --scope project
```

The plugin starts the docs-mcp engine with npx. Before the first release of `@docs-mcp/cli` on npm,
npx can't fetch the engine. To run the engine from a clone of this repository, see
[Make the engine available](docs/how-to/install-kb-kit.md#make-the-engine-available).

To create a knowledge base after the install, run `npx -y @docs-mcp/cli@3 init` in an empty folder,
and then run `/kb-kit:bootstrap-initiative` in your AI coding tool. The tutorial walks you through
both steps.

For Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, and Kiro, and for updating and removing
kb-kit, see the [installation guide](docs/how-to/install-kb-kit.md).

## Do a task

Each task in a knowledge base has a skill, which runs as `/kb-kit:SKILL_NAME`, and a guide that
describes the task from your side. The following table lists the tasks that come up most often:

| What you want to do                                    | Skill or command               | Guide                                                                      |
| ------------------------------------------------------ | ------------------------------ | -------------------------------------------------------------------------- |
| Start a project or topic                               | `/kb-kit:bootstrap-initiative` | [Start an initiative](docs/how-to/start-an-initiative.md)                  |
| Turn notes, a transcript, or an article into documents | `/kb-kit:maintain-source`      | [Add raw material](docs/how-to/add-raw-material.md)                        |
| Write, accept, replace, or remove a decision           | `/kb-kit:maintain-source`      | [Record and accept a decision](docs/how-to/record-and-accept-a-decision.md) |
| Map what a topic needs you to decide                   | `/kb-kit:research-topic`       | [Research a topic](docs/how-to/research-a-topic.md)                        |
| Find contradictions, gaps, and outdated conclusions    | `/kb-kit:sweep-corpus`         | [Run a review pass](docs/how-to/run-a-review-pass.md)                      |
| Write or refresh the wiki pages                        | `/kb-kit:maintain-knowledge`   | [Maintain the wiki](docs/how-to/maintain-the-wiki.md)                      |
| Check the files before a commit                        | `docs-mcp check`               | [Check a knowledge base](docs/how-to/check-a-knowledge-base.md)            |

When something doesn't work, see [Troubleshoot kb-kit](docs/how-to/troubleshoot.md). For the other
guides, such as team work, scheduled runs, and workspace customization, and for the reference
pages on the skills, the commands, and the file layout, see the
[documentation index](docs/README.md).

## Why kb-kit is built this way

Many tools help AI agents keep knowledge. kb-kit answers one question: what did the team decide,
and does that decision still hold? A person decides what's true before a decision takes effect,
and the files stay plain Markdown in git. For the comparison with other tools and the reasoning
behind each design choice, see
[Why kb-kit is built this way](docs/explanation/why-kb-kit-is-built-this-way.md).

## Repository layout

The repository has three parts:

- `packages/`: the docs-mcp engine, in five packages: `core`, `host`, `mcp`, `cli`, and
  `test-utils`.
- `plugins/kb-kit/`: the plugin. `skills/` holds the 6 skills and the briefs they hand to subagents,
  `bin/kb-kit.mjs` is the installer for other harnesses, and `.mcp.json` starts the engine.
- `evals/workspace/`: a knowledge base with a fictional corpus that the evals run in.

`docs/` holds the documentation for people who use kb-kit. The marketplace file
`.claude-plugin/marketplace.json` lists the plugin. To change the engine or the plugin, see
[`CONTRIBUTING.md`](CONTRIBUTING.md). For how the engine, the plugin, and a workspace divide the
work, see [`ARCHITECTURE.md`](ARCHITECTURE.md).

## License

kb-kit is released under the [MIT License](LICENSE).
