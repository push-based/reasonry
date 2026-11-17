# Working in this repository

This repository holds the Wikiphant engine, the Wikiphant plugin, and the knowledge-base workspace
their evals run in. These rules cover development of the engine and the plugin. The rules for
working inside a knowledge base live in that workspace's own `AGENTS.md`.

## Repository map

The repository has three parts:

- `packages/`: the Wikiphant engine. Five packages (`core`, `host`, `mcp`, `cli`, and
  `test-utils`) built with Nx. The root `scripts/` folder belongs to the engine too.
- `plugins/wikiphant/`: the Wikiphant plugin. Skills with their briefs, the `.mcp.json` that starts the
  engine, and the `wikiphant-skills` installer.
- `evals/workspace/`: a knowledge-base workspace with the fictional `test-initiative` corpus. The
  answer key for its planted defects is `evals/fixtures/test-initiative-answer-key.md`, outside the
  workspace, so that no agent reads it during a run.

## Principles

The engine and the plugin are separated by these principles:

1. The engine doesn't know about the skills: it holds no skill names, agent names, or plugin
   paths.
2. The skills use only the engine's public contract: the MCP tools, the `wikiphant` command, the
   configuration and manifest schema, and the workspace layout.
3. Each fact has one owner. The engine owns the machine contract, the plugin owns procedures and
   editorial policy, and a workspace owns its own values.
4. Keep moving parts and duplicates to a minimum. A file that derives entirely from other sources
   doesn't exist.
5. An engine release doesn't change a workspace's contract silently.

## The boundary test

`tests/engine-plugin-boundary.test.ts` enforces principles 1 and 2 and checks that every tool the
plugin names exists in the engine's tool registry. The test allows no exceptions: if it fails, fix
the violation.

## Contract changes

If you change the contract of an MCP tool, the `wikiphant` command, or the workspace
configuration, mark the commit as a breaking change: `feat(mcp)!: ...`, or a `BREAKING CHANGE:`
footer. The release raises the engine's major version from that commit, once per release however
many breaking commits the release holds. Don't edit a `version` field by hand. The engine packages
share one version. A change to the workspace configuration also needs a `wikiphant migrate` step
that brings an older workspace up to date.

The plugin starts the engine by major version. When the engine's major version changes, update
`ENGINE_MAJOR` in `plugins/wikiphant/bin/wikiphant-skills.mjs`, the command in
`plugins/wikiphant/.mcp.json`, and every `@push-based/wikiphant@N` in the skills, in `README.md`,
and in `docs/`; the plugin's self-test fails while the skills or `.mcp.json` disagree.

## Before you commit

Run the full check suite from the repository root:

```bash
pnpm test && pnpm typecheck && pnpm check && pnpm lint && pnpm format:check && node plugins/wikiphant/bin/wikiphant-skills.mjs --self-test
```

The CI workflow in `.github/workflows/ci.yml` runs the same commands on every pull request and on
every push to `main`. If you change the suite, change both.

For the plugin's own checks, the eval workflow, and releases, see
[CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

`docs/` holds the documentation for people who use Wikiphant, sorted by the four Diátaxis kinds:
tutorials, how-to guides, reference, and explanation. `README.md` introduces Wikiphant and links
there. A page in `docs/` describes a procedure from the person's side and links to the skill that
owns it: it doesn't restate the skill. The exception is
`docs/explanation/what-the-agent-does.md`, which explains the agent's side of a skill and the
reason for each step. If a change alters what a page describes, such as a command, a tool, a
skill's mode or steps, or the preset, update the page in the same commit.

`website/` renders `docs/` as a Docusaurus site and holds no content of its own. If you add,
rename, or remove a page, update the list in `docs/README.md`: the site's sidebar follows it.

## Architecture

[ARCHITECTURE.md](ARCHITECTURE.md) describes how the engine, the plugin, and a workspace divide the
work, and why. If a change alters what it describes, update it in the same commit.
