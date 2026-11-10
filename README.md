# kb-kit

kb-kit helps a team keep a record of its decisions that AI agents can maintain and rely on. Agents
draft the documents and look for problems in them. A person decides which decisions count.

The record answers three questions: what did you decide, on what evidence, and does that decision
still hold?

## Get started

To start using kb-kit, install the plugin and create a knowledge base.

### Install kb-kit

Claude Code installs kb-kit as a plugin. Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, and
Kiro install it with the `kb-kit` command.

To install kb-kit for one project in Claude Code, add this repository as a marketplace and install
the plugin with project scope:

```bash
claude plugin marketplace add push-based/kb-kit
```

```bash
claude plugin install kb-kit@kb-kit --scope project
```

For other harnesses, see the [kb-kit plugin README](plugins/kb-kit/README.md).

The plugin starts the docs-mcp engine with npx. Before the first release of `@docs-mcp/cli` on npm,
npx can't fetch the engine. To run the engine from a clone of this repository, see
[Make the engine available](docs/how-to/install-kb-kit.md#make-the-engine-available).

### Create a knowledge base

After you install kb-kit, follow these steps to create a knowledge base:

1. In an empty folder, run `npx -y @docs-mcp/cli@3 init`.
2. In your AI coding tool, run `/kb-kit:bootstrap-initiative`. The skill interviews you and creates
   an initiative, a folder for one project or topic.
3. To add your first material, run `/kb-kit:maintain-source`.

For the same steps as a lesson with an example, see
[Build your first knowledge base](docs/tutorials/first-knowledge-base.md).

### Migrate an earlier knowledge base

A knowledge base created for an engine before docs-mcp 3 keeps its documents and needs the
contract that docs-mcp 3 reads. To migrate it, open a git checkout with no uncommitted changes and
run `/kb-kit:migrate-initiative`. The skill shows what `docs-mcp migrate` plans to change, asks you
the questions that the command can't settle, applies the migration, and commits it.

The migration doesn't remove the engine copy, the skills, and the hooks that an earlier knowledge
base carried. For the full steps and that cleanup, see
[Migrate a knowledge base to docs-mcp 3](docs/how-to/migrate-a-knowledge-base.md).

## Documentation

This README introduces kb-kit. The working documentation is in [`docs/`](docs/README.md), in four
parts:

- [Tutorial](docs/tutorials/first-knowledge-base.md): A lesson that takes you from an empty folder
  to an accepted decision.
- [How-to guides](docs/README.md#how-to-guides): The steps for each task, such as adding material,
  accepting a decision, running a review pass, and connecting another repository.
- [Reference](docs/README.md#reference): The skills, the `docs-mcp` command, the MCP tools, and the
  workspace layout.
- [Explanation](docs/README.md#explanation): The reasoning behind the design.

## The problem

Agents make a wiki cheap to write. They don't tell you whether the wiki is still true.

Automatic checks can't tell you either, because they look at the form of a document and not at what
it says. During the development of kb-kit, one changed decision left 7 other documents out of date
for a week, and the validator reported all of them as clean.

## What's in a knowledge base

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

## How you work with it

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

## Skills

kb-kit has 6 skills, and each one runs as `/kb-kit:SKILL_NAME`: `bootstrap-initiative`,
`maintain-source`, `research-topic`, `sweep-corpus`, `maintain-knowledge`, and
`migrate-initiative`. For what each skill does and what it asks you, see
[Skills](docs/reference/skills.md).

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
