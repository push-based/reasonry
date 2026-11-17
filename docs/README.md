# Wikiphant documentation

![Wikiphant: a purple elephant with glasses reads a book, next to the name Wikiphant](assets/wikiphant-banner.webp)

This folder holds the documentation for people who use Wikiphant. The pages follow the
[Diátaxis](https://diataxis.fr/) framework, which sorts documentation into four kinds by what the
reader needs: a lesson, the steps for a task, a description to look up, or the reasoning behind a
design.

For what Wikiphant is and the problem it addresses, start with the [Wikiphant README](../README.md).

## Tutorials

A tutorial is a lesson that takes you to a first result, one step at a time:

- [Build your first knowledge base](tutorials/first-knowledge-base.md): Create a workspace, start
  an initiative, add material, and accept a decision.

## How-to guides

A how-to guide gives the steps for one task. The guides are listed in the order a team usually
needs them:

- [Install Wikiphant](how-to/install-wikiphant.md): Install the plugin, check the installation,
  update it, and remove it.
- [Start an initiative](how-to/start-an-initiative.md): Add a project or topic with its own ID
  prefix, tags, and rules.
- [Add raw material](how-to/add-raw-material.md): Turn notes, a transcript, or an article into
  documents.
- [Record and accept a decision](how-to/record-and-accept-a-decision.md): Write one document,
  accept a decision through the challenge gate, replace a decision, and remove a mistaken document.
- [Research a topic](how-to/research-a-topic.md): Map where the knowledge base disagrees before
  you decide.
- [Run a review pass](how-to/run-a-review-pass.md): Find open decisions, contradictions, gaps, and
  conclusions whose evidence changed.
- [Maintain the wiki](how-to/maintain-the-wiki.md): Generate, refresh, and remove wiki pages, and
  export a bundle.
- [Write a deliverable from the knowledge base](how-to/write-a-deliverable.md): Write a document
  for an audience, with each claim traced to its source, and keep it current.
- [Connect a consumer repository](how-to/connect-a-consumer-repository.md): Let an agent in another
  project search and read the knowledge base and report a problem.
- [Check a knowledge base](how-to/check-a-knowledge-base.md): Run the checks before a commit, add a
  pre-commit hook, and view the graph and the status board.
- [Work on a knowledge base as a team](how-to/work-as-a-team.md): Use branches and pull requests,
  resolve two documents with the same ID, and agree on the team's rules.
- [Run skills on a schedule with Claude Code](how-to/run-skills-on-a-schedule.md): Start a review
  pass from a scheduler with a headless run that reports and changes no document.
- [Customize a workspace](how-to/customize-a-workspace.md): Change the statuses, the required
  sections, the document types, the wiki page types, the tags, and the rules for agents.
- [Add a hook to an initiative](how-to/add-a-hook-to-an-initiative.md): Add one initiative's own
  checks as a JavaScript module.
- [Use Wikiphant in another harness](how-to/use-wikiphant-in-another-harness.md): Run the skills in
  Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, or Kiro.
- [Migrate a knowledge base from docs-mcp](how-to/migrate-a-knowledge-base.md): Bring a
  knowledge base that docs-mcp read up to the contract Wikiphant reads, and clean up what the
  migration leaves.
- [Troubleshoot Wikiphant](how-to/troubleshoot.md): Fix a server that doesn't start, a skill that
  doesn't load, and a check that fails.

## Reference

A reference page describes what exists, for you to look up while you work:

- [Skills](reference/skills.md): The 6 skills, their modes, and what each one asks you.
- [Commands and tools](reference/commands-and-tools.md): The `wikiphant` command, the
  `wikiphant-skills` installer, the tools of the two MCP servers with their parameters, and the
  upsert request.
- [Workspace](reference/workspace.md): The folder layout, the document types and statuses, and the
  configuration files.
- [Document fields](reference/document-fields.md): The frontmatter fields and the body sections of
  source documents, reports, and wiki pages.
- [Glossary](reference/glossary.md): The terms that this documentation uses, each in one sentence.

## Explanation

An explanation covers the reasoning behind Wikiphant:

- [Why Wikiphant is built this way](explanation/why-wikiphant-is-built-this-way.md): What question
  Wikiphant answers, compared with a wiki, agent memory, and company search, and the reason for each
  main design choice.
- [What the agent does during a task](explanation/what-the-agent-does.md): The agent's side of
  intake, the challenge gate, research, the review pass, and the wiki, and the reason for each
  step.
- [Architecture](../ARCHITECTURE.md): How the engine, the plugin, and a workspace divide the work.

## Contributor documentation

To change the engine or the plugin, see [Contributing to Wikiphant](../CONTRIBUTING.md) and the rules
in [Working in this repository](../AGENTS.md).
