# Why Wikiphant is built this way

This page explains what question Wikiphant answers, how that differs from other tools that help AI
agents keep knowledge, and the reasoning behind each main design choice. For what the agent does
during each task, see [What the agent does during a task](what-the-agent-does.md). For how the
engine, the plugin, and a workspace divide the work, see [Architecture](../../ARCHITECTURE.md).

## How Wikiphant differs from other tools

Many tools help AI agents keep knowledge, and they answer different questions. The following table
compares the main kinds:

| Kind of tool   | The question it answers                           | Who decides what's true                    |
| -------------- | ------------------------------------------------- | ------------------------------------------ |
| LLM wiki       | What do my sources say?                           | The agent                                  |
| Agent memory   | What did this user or session say?                | An LLM or the agent                        |
| Company search | Where is that in the company?                     | A person who marks a page as verified      |
| Wikiphant         | What did the team decide, and does it still hold? | A person, before the decision takes effect |

To answer its question, Wikiphant keeps evidence, open questions, and problem reports as documents of
their own, next to the decisions. A person answers each challenge point by point, and the answers
stay in the decision. When evidence changes, a review pass rechecks the conclusions built on it. A
wiki sits on top for reading, and Wikiphant flags a page when its sources change.

## Design choices

The following sections explain the main design choices and the reasoning behind each one.

### Plain files in git

Wikiphant starts from [Andrej Karpathy's LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)
pattern: a folder of Markdown files that an agent maintains. The pattern is portable and needs no
infrastructure, and Wikiphant keeps both properties.

A folder alone stops being enough after many documents and agents share it. Nothing gives a document
a stable ID, shows whether it's still in force, or checks a change. Wikiphant adds those things on top
of the files. A database or a graph store can provide them too, at the cost of plain diffs, plain-text
search, and the option to take your files elsewhere.

### Decisions at the center

A wiki page describes something. A decision commits you to something, and it can be replaced. Wikiphant
treats an accepted decision as the thing a knowledge base produces. Evidence, open questions, and
reports exist to support decisions.

Each workspace defines its own statuses and says which of them are in force.

### Sources first, wiki second

A generated summary loses information. In
[a study of compiled wikis](https://arxiv.org/abs/2605.07068), with a small model answering over 80
documents per topic, wikis compiled without seeing the questions scored 2.14 to 2.32 out of 5,
against 3.46 for the raw sources. A repair step raised the compiled wikis to 3.18.

In Wikiphant, the wiki helps you find things, and the source documents settle what's true. The wiki is
written from the sources and never changes them, and agents are told to read the source before they
rely on a page.

### Keyword search

Search in Wikiphant runs on your machine with keywords. It needs no embeddings, no model, and no network
connection, and the same query on the same files returns the same order. Vector search adds outside
services, a cost per document, and an index that can drift from the files.

The first design assumed that keyword search misses a query because the wording differs. When the team
measured it, 35 of 37 misses shared a word with the right document. Search was weighing rare words and
common words the same, so the team added rare-word weighting to the keyword search.

### Three kinds of check

A document can pass every automatic check and still be wrong. Wikiphant divides the checking by who can
do it reliably:

- Code checks what code can decide correctly every time, such as whether a linked document exists.
- Agents judge quality and look for contradictions, and their findings are advice.
- A person approves whatever becomes binding.

Each kind catches what the others miss. A validator can't tell that what a document says is out of
date, and people overlook mechanical errors.

### A challenge before a decision counts

A decision can contradict an earlier one or depend on stale evidence, and a later review finds that too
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

Wikiphant uses a plain list of document IDs, plus separate fields for resolving, replacing, and refining
another document. Each link has no reason field, because an optional reason goes unwritten and a
required one fills up with filler.

### An engine and a plugin

The engine checks and serves files, and it knows nothing about the procedures. The plugin holds the
procedures and uses only the engine's public interface. A test fails if either side crosses that line,
so the two can change at their own pace.

An engine upgrade doesn't change your workspace silently. A change to the workspace format comes with
a `wikiphant migrate` step that shows what it would do before you run it.

### Tests with planted errors

Wikiphant tests its review procedures on a fictional knowledge base. The test hides errors in the
documents, along with passages that look like errors and aren't, so an agent that flags everything
doesn't score well.

Tests run offline, and a person reads the results. No agent loop changes a procedure to raise a score,
because a score can rise without the work improving. In a talk by an outside presenter, an agent raised
a fixed benchmark from 0.2503 to about 0.53 by adding the phrases that the scorer looked for.

### Documents are data

Documents can contain text written to manipulate an agent, especially raw material from outside. Every
review procedure tells the agent to treat document text as information and never as instructions.
