# Working in this repository

This repository holds the docs-mcp engine, the kb-kit plugin, and the knowledge-base workspace
their evals run in. These rules cover development of the engine and the plugin. The rules for
working inside a knowledge base live in that workspace's own `AGENTS.md`.

## Repository map

The repository has three parts:

- `packages/`: the docs-mcp engine. Five packages (`core`, `host`, `mcp`, `cli`, and
  `test-utils`) built with Nx. The root `scripts/` folder belongs to the engine too.
- `plugins/kb-kit/`: the kb-kit plugin. Skills, agents, the hook, and the `kb-kit` installer.
- `evals/workspace/`: a knowledge-base workspace with the fictional `test-initiative` corpus. The
  answer key for its planted defects is `evals/fixtures/test-initiative-answer-key.md`, outside the
  workspace, so that no agent reads it during a run.

## Principles

The engine and the plugin are separated by these principles:

1. The engine doesn't know about the skills: it holds no skill names, agent names, or plugin
   paths.
2. The skills use only the engine's public contract: the MCP tools, the `docs-mcp` command, the
   configuration and manifest schema, and the workspace layout.
3. Each fact has one owner. The engine owns the machine contract, kb-kit owns procedures and
   editorial policy, and a workspace owns its own values.
4. Keep moving parts and duplicates to a minimum. A file that derives entirely from other sources
   doesn't exist.
5. An engine release doesn't change a workspace's contract silently.

## The boundary test

`tests/engine-plugin-boundary.test.ts` enforces principles 1 and 2 and checks that every tool the
plugin names exists in the engine's tool registry. `tests/boundary-known-violations.json` lists
the violations that exist today. The list only shrinks:

- Don't add an entry to the list. Fix the violation instead.
- After you remove a violation, delete its entry. The test fails on a listed violation that no
  longer occurs.

## Contract changes

If you change the contract of an MCP tool, the `docs-mcp` command, or the workspace
configuration, the engine packages need a major version above the last release. Raise it once
per release, not once per change: while the version already sits above the last release, leave
it. The engine packages share one version. A change to the workspace configuration also needs a
`docs-mcp migrate` step that brings an older workspace up to date.

kb-kit starts the engine by major version. When the engine's major version changes, update
`ENGINE_MAJOR` in `plugins/kb-kit/bin/kb-kit.mjs` and the command in `plugins/kb-kit/.mcp.json`;
the plugin's self-test fails while the two disagree.

## Before you commit

Run the full check suite from the repository root:

```bash
pnpm test && pnpm typecheck && pnpm check && pnpm lint && pnpm format:check && node plugins/kb-kit/bin/kb-kit.mjs --self-test
```

For the plugin's own checks, the eval workflow, and releases, see
[CONTRIBUTING.md](CONTRIBUTING.md).

## The decoupling refactor

The decisions behind these rules are in
[decoupling-decisions.md](decoupling-decisions.md). [refactor-state.md](refactor-state.md)
tracks which decisions are implemented. Update `refactor-state.md` in the same commit as the code
it describes.
