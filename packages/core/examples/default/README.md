# Knowledge base

This folder is a Wikiphant workspace: a knowledge base of decisions, open questions, and evidence,
grouped into initiatives. The Wikiphant engine validates it, indexes it, and serves it to agents
over MCP. `wikiphant.config.json` holds the workspace's contract: document types, statuses, ID
rules, templates, and search settings.

## Layers

The workspace has three layers:

- `source/`: the documents people decide on. Each folder in `source/initiatives/` that holds an
  `initiative.json` is an initiative. Inside it, each document type has its own folder: `decisions/`
  for decisions, `questions/` for open questions, `evidence/` for evidence, and `context/` and
  `plan/` for the charter and other background. A document's status lives in its frontmatter.
  `source/reports/` holds reports about defects in the corpus.
- `wiki/`: pages synthesized from the source documents, in Open Knowledge Format. Each page names
  the documents it rests on.
- `output/`: documents produced from the knowledge base for a specific audience.

`templates/initiative/` is the skeleton the engine copies for a new initiative.

## Rules for agents

`AGENTS.md` holds the rules for agents that work in this workspace. An initiative can add its
own rules in its own `AGENTS.md`.

## Connect a consumer repository

To let an agent in another repository consult this knowledge base, add the Reader server to that
repository's MCP configuration. The server runs `wikiphant serve --reader` in this folder. Through
it, the agent can search and read the knowledge base, and the only change it can make is to file a
report. Then have that agent call `get_activation` with the initiatives the repository consumes,
and save the stanza it returns in the repository's `AGENTS.md` file.

## Checks

To check the workspace, run `npx -y @push-based/wikiphant@1 check`. To keep a failing document out
of a commit, run the same command with `--strict` from a pre-commit hook: `--strict` fails on
warnings too. To upgrade a workspace written for an older version of the engine, run `npx -y
@push-based/wikiphant@1 migrate`.
