# Reasonry documentation

![Reasonry logo: four rounded blocks stacked like bricks, next to the name Reasonry](assets/reasonry-lockup.svg#gh-light-mode-only)
![Reasonry logo: four rounded blocks stacked like bricks, next to the name Reasonry](assets/reasonry-lockup-dark.svg#gh-dark-mode-only)

Reasonry helps a team keep a record of its decisions that AI agents can maintain and rely on. If
you haven't used Reasonry, start with the tutorials. If you have a task, find its guide in the
list of how-to guides. For the document types, the statuses, and how they fit together, read
[Concepts](explanation/concepts.md).

For what Reasonry is and the problem it addresses, see the [Reasonry README](../README.md).

## Tutorials

The three tutorials use one example, and each one continues where the one before it ends:

- [Build your first knowledge base](tutorials/first-knowledge-base.md): Create a workspace, start
  an initiative, add material, and accept a decision.
- [Share the knowledge base](tutorials/share-the-knowledge-base.md): Generate the wiki, write a
  summary for another team, and let an agent in another repository read the decisions.
- [Change a decision](tutorials/change-a-decision.md): Replace the decision when the evidence
  changes, and update what depends on it with a review pass.

## How-to guides

Each guide gives the steps for one task. The guides are in the order in which a team usually
needs them:

- [Install Reasonry](how-to/install-reasonry.md): Install Reasonry in Claude Code or in another
  AI coding tool, check the installation, update it, and remove it.
- [Work with documents](how-to/work-with-documents.md): Start an initiative, turn raw material
  into documents, accept or replace a decision, settle an open question, and remove a mistaken
  document.
- [Research a topic and run a review pass](how-to/research-and-review.md): Map where the knowledge
  base disagrees before you decide, and find contradictions, gaps, and outdated conclusions, in a
  session or on a schedule.
- [Maintain the wiki and write deliverables](how-to/maintain-the-wiki.md): Generate, refresh, and
  remove wiki pages, write a document for an audience, and export a bundle.
- [Connect a consumer repository](how-to/connect-a-consumer-repository.md): Let an agent in another
  project search and read the knowledge base and report a problem.
- [Check a knowledge base and work as a team](how-to/check-a-knowledge-base.md): Run the checks
  before a commit and in pull requests, resolve two documents with the same ID, and view the graph
  and the status board.
- [Customize a workspace](how-to/customize-a-workspace.md): Change the statuses, the required
  sections, the document types, the tags, and the rules for agents, and add an initiative's own
  checks.
- [Troubleshoot Reasonry](how-to/troubleshoot.md): Fix a server that doesn't start, a skill that
  doesn't load, and a check that fails.

## Reference

Look up a skill, a command, a tool, a file, or a field while you work:

- [Skills, commands, and tools](reference/commands-and-tools.md): The 6 skills with their modes,
  the `reasonry` command, the `reasonry-skills` installer, and the tools of the two MCP servers
  with their parameters.
- [Workspace](reference/workspace.md): The folder layout, the document types and statuses, and the
  configuration files.
- [Document fields](reference/document-fields.md): The frontmatter fields and the body sections of
  source documents, reports, and wiki pages.

## Explanation

These pages give the reasons behind the design of Reasonry:

- [Concepts](explanation/concepts.md): The knowledge base, initiatives, the document types, the
  statuses, links, and the wiki, with each term defined.
- [Why Reasonry is built this way](explanation/why-reasonry-is-built-this-way.md): What question
  Reasonry answers, compared with a wiki, agent memory, and company search, and the reason for each
  main design choice.
- [What the agent does during a task](explanation/what-the-agent-does.md): The agent's side of
  intake, the challenge gate, research, the review pass, and the wiki, and the reason for each
  step.

## Contributor documentation

To change the engine or the plugin, see [Contributing to Reasonry](../CONTRIBUTING.md) and the rules
in [Working in this repository](../AGENTS.md). For how the engine, the plugin, and a workspace
divide the work, see [Architecture](../ARCHITECTURE.md).
