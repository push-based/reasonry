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

### Create a knowledge base

After you install kb-kit, follow these steps to create a knowledge base:

1. In an empty folder, run `npx -y @docs-mcp/cli@3 init`.
2. In your AI coding tool, run `/kb-kit:bootstrap-initiative`. The skill interviews you and creates
   an initiative, a folder for one project or topic.
3. To add your first material, run `/kb-kit:maintain-source`.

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

Each skill runs as `/kb-kit:SKILL_NAME`. The skills cover the life of a knowledge base:

- `bootstrap-initiative`: Start a new initiative after an interview about its goal, scope, owners,
  vocabulary, and domain.
- `maintain-source`: Turn raw material into documents, write ADRs, RFCs, and evidence, change their
  status through the challenge gate, and remove a mistaken document.
- `research-topic`: Map where the corpus disagrees on a topic, settle the open axes one answer at a
  time, and write the result as draft ADRs.
- `sweep-corpus`: A regular pass over open decisions, open reports, contradictions and redundancy,
  gaps in the graph, drift in conclusions, stale wiki pages, and candidates for agent artifacts.
- `maintain-knowledge`: Generate, refresh, and remove wiki pages, and export a topic as an Open
  Knowledge Format bundle.
- `migrate-initiative`: Bring a workspace or an older initiative up to the engine's contract with
  `docs-mcp migrate`.

## How kb-kit differs from other tools

Many tools help AI agents keep knowledge, and they answer different questions. The following table
compares the main kinds:

| Kind of tool   | The question it answers                           | Who decides what's true                    |
| -------------- | ------------------------------------------------- | ------------------------------------------ |
| LLM wiki       | What do my sources say?                           | The agent                                  |
| Agent memory   | What did this user or session say?                | An LLM or the agent                        |
| Company search | Where is that in the company?                     | A person who marks a page as verified      |
| kb-kit         | What did the team decide, and does it still hold? | A person, before the decision takes effect |

To answer its question, kb-kit keeps evidence, open questions, and problem reports as documents of
their own, next to the decisions. A person answers each challenge point by point, and the answers
stay in the decision. When evidence changes, a review pass rechecks the conclusions built on it. A
wiki sits on top for reading, and kb-kit flags a page when its sources change.

## Why kb-kit is built this way

The following sections explain the main design choices and the reasoning behind each one.

### Plain files in git

kb-kit starts from [Andrej Karpathy's LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)
pattern: a folder of Markdown files that an agent maintains. The pattern is portable and needs no
infrastructure, and kb-kit keeps both properties.

A folder alone stops being enough after many documents and agents share it. Nothing gives a document
a stable ID, shows whether it's still in force, or checks a change. kb-kit adds those things on top
of the files. A database or a graph store can provide them too, at the cost of plain diffs, plain-text
search, and the option to take your files elsewhere.

### Decisions at the center

A wiki page describes something. A decision commits you to something, and it can be replaced. kb-kit
treats an accepted decision as the thing a knowledge base produces. Evidence, open questions, and
reports exist to support decisions.

Each workspace defines its own statuses and says which of them are in force.

### Sources first, wiki second

A generated summary loses information. In
[a study of compiled wikis](https://arxiv.org/abs/2605.07068), with a small model answering over 80
documents per topic, wikis compiled without seeing the questions scored 2.14 to 2.32 out of 5,
against 3.46 for the raw sources. A repair step raised the compiled wikis to 3.18.

In kb-kit, the wiki helps you find things, and the source documents settle what's true. The wiki is
written from the sources and never changes them, and agents are told to read the source before they
rely on a page.

### Keyword search

Search in kb-kit runs on your machine with keywords. It needs no embeddings, no model, and no network
connection, and the same query on the same files returns the same order. Vector search adds outside
services, a cost per document, and an index that can drift from the files.

The first design assumed that keyword search misses a query because the wording differs. When the team
measured it, 35 of 37 misses shared a word with the right document. Search was weighing rare words and
common words the same, so the team added rare-word weighting to the keyword search.

### Three kinds of check

A document can pass every automatic check and still be wrong. kb-kit divides the checking by who can
do it reliably:

- Code checks what code can decide correctly every time, such as whether a linked document exists.
- Agents judge quality and look for contradictions, and their findings are advice.
- A person approves whatever becomes binding.

Each kind catches what the others miss. A validator can't tell that what a document says is out of
date, and people overlook mechanical errors.

### A challenge before a decision counts

A decision can contradict an earlier one or rest on stale evidence, and a later review finds that too
late. The challenge happens before a decision is accepted, and the answers stay in the decision, so a
later reader can see what was considered.

A required section in every decision doesn't do this job, because filler can satisfy it. The value
comes from the person's answers.

### Changes that preview first

Tools that change a document show the result first and write only when told to. A status change edits
only the lines it needs to, so a real change isn't buried under reordered formatting. The engine has
no tool that deletes a document. Removing a document created in error is a separate mode of the
`maintain-source` skill.

### Separate servers for maintainers and readers

Agents that maintain the knowledge base connect to one server. Agents in other projects connect to
another, where the only change they can make is to file a report.

Two servers replace permission checks inside one server, because a permission check is code, and code
has bugs. A tool that a server doesn't offer can't be misused.

### Simple links

An early design had 10 kinds of link between documents. In practice, the generic `related` link made
up 91% of all links, and 5 kinds went unused. Authors and agents choose the default.

kb-kit uses a plain list of document IDs, plus separate fields for resolving, replacing, and refining
another document. Each link has no reason field, because an optional reason goes unwritten and a
required one fills up with filler.

### An engine and a plugin

The engine checks and serves files, and it knows nothing about the procedures. The plugin holds the
procedures and uses only the engine's public interface. A test fails if either side crosses that line,
so the two can change at their own pace.

An engine upgrade doesn't change your workspace silently. A change to the workspace format comes with
a `docs-mcp migrate` step that shows what it would do before you run it.

### Tests with planted errors

kb-kit tests its review procedures on a fictional knowledge base. The test hides errors in the
documents, along with passages that look like errors and aren't, so an agent that flags everything
doesn't score well.

Tests run offline, and a person reads the results. No agent loop changes a procedure to raise a score,
because a score can rise without the work improving. In a talk by an outside presenter, an agent raised
a fixed benchmark from 0.2503 to about 0.53 by adding the phrases that the scorer looked for.

### Documents are data

Documents can contain text written to manipulate an agent, especially raw material from outside. Every
review procedure tells the agent to treat document text as information and never as instructions.

## Repository layout

The repository has three parts:

- `packages/`: the docs-mcp engine, in five packages: `core`, `host`, `mcp`, `cli`, and
  `test-utils`.
- `plugins/kb-kit/`: the plugin. `skills/` holds the 6 skills and the briefs they hand to subagents,
  `bin/kb-kit.mjs` is the installer for other harnesses, and `.mcp.json` starts the engine.
- `evals/workspace/`: a knowledge base with a fictional corpus that the evals run in.

The marketplace file `.claude-plugin/marketplace.json` lists the plugin. To change the engine or
the plugin, see [`CONTRIBUTING.md`](CONTRIBUTING.md). For how the engine, the plugin, and a
workspace divide the work, see [`ARCHITECTURE.md`](ARCHITECTURE.md).

## License

kb-kit is released under the [MIT License](LICENSE).
