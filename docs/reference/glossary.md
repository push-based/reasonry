# Glossary

This page defines the terms that the Wikiphant documentation uses. The status names are the ones in
the engine's preset. A knowledge base can rename them.

## Parts of Wikiphant

- **Wikiphant plugin:** The part that you install in your AI coding tool. It holds the skills.
- **Wikiphant engine:** The program that checks the files and serves them to AI coding tools. The
  plugin starts it. On the command line, it's the `wikiphant` command.
- **Skill:** A procedure that the agent follows with you, such as `maintain-source`. In Claude Code,
  a skill runs as `/wikiphant:SKILL_NAME`.
- **Agent:** The AI coding tool at work on your request, such as Claude Code.
- **Harness:** Another word for an AI coding tool. The installer's documentation uses it.
- **MCP:** The Model Context Protocol, a standard way for an AI coding tool to call an outside
  program. The engine is an MCP server.

## The knowledge base

- **Knowledge base:** A folder of Markdown files in git that records a team's decisions, with the
  evidence and the open questions around them.
- **Workspace:** The same folder, seen as files: the configuration, the documents, and the rules for
  agents. The commands and the configuration use this word.
- **Initiative:** A folder inside the knowledge base for one project or topic. Each initiative has
  its own ID prefix and its own tags.
- **Raw material:** Anything that holds decisions, questions, or findings before intake: notes, a
  transcript, an article. Raw material isn't a document.
- **Wiki:** Readable pages that the agent writes from the documents. The documents settle what is
  true, and the wiki helps a reader find it.
- **Graph:** The `graph.json` file, which lists the documents and the links between them. The
  engine generates it.

## Documents

- **Document:** One Markdown file with an ID and a status, in an initiative or, for a report, in
  the `source/reports/` folder.
- **Decision:** One decision, the reason for it, and what it replaced. Example ID: `DEC-TT-0001`.
- **Open question:** Something that the team hasn't settled. The type's name in the configuration
  is `question`. Example ID: `Q-TT-0001`.
- **Evidence:** A finding, a measurement, or a source that a decision can cite. Example ID:
  `EVID-TT-0001`.
- **Report:** A note that something in the knowledge base looks wrong. Agents file reports, and you
  decide what happens to each one.

## Statuses

- **Draft:** The first status of a decision. A draft records a proposal and commits nobody.
- **Accepted:** The status of a decision that is in force. A person accepts a decision after the
  challenge gate.
- **Superseded:** The status of a decision or a piece of evidence that was replaced, or that
  stopped applying. The document stays in the knowledge base and names its replacement.
- **Live:** A status that a reader acts on, such as `draft`, `accepted`, `open`, or `active`.
- **Retired:** A status that a reader doesn't act on: `rejected`, `superseded`, or `resolved`.
- **Provisional:** A draft decision or an open question.
- **Binding:** In force. Every live document that isn't provisional is binding, such as an accepted
  decision or active evidence.

## Procedures

- **Intake:** The agent reads raw material, proposes documents, and writes the ones that you
  approve.
- **Challenge gate:** The check that a decision passes before it's accepted. The agent tests the
  decision against the knowledge base, and you answer each finding.
- **Review pass:** A regular pass in which the agent looks for contradictions, gaps, and
  conclusions whose evidence changed.
- **Check:** The engine's validation of the files, which you run with `wikiphant check`.

For how these terms fit together, see [Concepts](../explanation/concepts.md). For the folder layout
and the full list of document types, see [Workspace](workspace.md). For what
the agent does during each task, see
[What the agent does during a task](../explanation/what-the-agent-does.md).
