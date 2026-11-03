# Contributing to kb-kit

Every part of the kb-kit plugin lives under `plugins/kb-kit/`. Edit the files there. The plugin
has no build step, and its checks need Node.js 20 or later and Claude Code.

The repository root also holds a copy of the docs-mcp engine (`packages/`, `scripts/`, and the
pnpm, Nx, and TypeScript configuration) and a fictional eval corpus in `source/`. For the engine,
see [Work with the engine](#work-with-the-engine).

## Try a change

To load your working copy in Claude Code without installing it, start Claude Code in a
knowledge-base workspace with the `--plugin-dir` flag. Replace `KB_KIT_DIR` with the path to this
repository:

```bash
claude --plugin-dir KB_KIT_DIR/plugins/kb-kit
```

To try the installer for another harness without writing files, add `--dry-run`:

```bash
node plugins/kb-kit/bin/kb-kit.mjs install --target codex --dir PROJECT_DIR --dry-run
```

Replace `PROJECT_DIR` with the knowledge-base workspace.

## Run the checks

Run these checks from the repository root before you commit. The first command validates the
plugin manifest and components:

```bash
claude plugin validate plugins/kb-kit
```

The second validates the marketplace file:

```bash
claude plugin validate .
```

The third checks that every file reference inside the skills and agents resolves:

```bash
node plugins/kb-kit/skills/author-agent-artifact/scripts/verify-artifact.mjs plugins/kb-kit --quiet
```

The last installs every harness target twice into a temporary workspace and runs each wired hook
command:

```bash
node plugins/kb-kit/bin/kb-kit.mjs --self-test
```

## Work with the engine

The engine is the docs-mcp workspace from kb-template. It lets you validate the eval corpus, run
the MCP server that the agents call, and run the plugin's hook without a kb-template checkout.
It needs Node.js 22.18 or later and pnpm 11.

To install the dependencies and build the packages, run this command from the repository root:

```bash
pnpm install
```

The following commands cover the engine's own tests, the linter, the formatter check, the corpus checks, and the MCP server:

```bash
pnpm test
```

```bash
pnpm lint
```

```bash
pnpm format:check
```

```bash
pnpm check
```

```bash
pnpm mcp:internal
```

`pnpm check` validates `source/`. It also runs the agent artifact verifier from
`plugins/kb-kit/skills/author-agent-artifact/` when `output/ai/` exists. `graph.json` is generated
and git ignores it, so build it when you need it with
`node packages/cli/bin/docs-mcp.js graph build`.

### Use the repository as a knowledge-base workspace

The repository root works as a docs-mcp workspace, so you can run the skills against the eval
corpus here. These files wire it together:

| File | Role | First-use step |
| --- | --- | --- |
| `AGENTS.md` | The workspace rules: tooling, precedence, writing, and boundaries. The skills cite it. | None. Codex, Copilot, Cursor, and other harnesses read it directly. |
| `CLAUDE.md` | Imports `AGENTS.md`, because Claude Code reads `CLAUDE.md`, not `AGENTS.md`. | None |
| `.mcp.json` | Registers the `docs-mcp-internal` server from `packages/mcp/dist/`, which the agents and skills call. | Run `pnpm install` to build `dist/`, then approve the server when Claude Code asks. |
| `.claude/settings.json` | Declares this folder as the `kb-kit` marketplace and enables `kb-kit@kb-kit`. | Accept the plugin install prompt when you trust the folder. Headless `claude -p` runs don't prompt, so for those pass `--plugin-dir plugins/kb-kit`. |
| `wiki/` | The wiki layer: `SCHEMA.md`, an empty `index.md`, and an empty `log.md`. `maintain-wiki` reads `SCHEMA.md` before any write. | None |
| `output/` | Where `author-output-document` and the triage skills write deliverables. | None |

An installed plugin is a cached copy. While you edit `plugins/kb-kit/`, start Claude Code with
`--plugin-dir plugins/kb-kit` to load the working copy instead.

### Sync the engine from kb-template

kb-template stays the place to change the engine. This copy comes from kb-template `main` at
commit `b82ffdc` (2026-11-03), with these local changes:

- `packages/cli/src/commands/check.ts` runs the artifact verifier from `plugins/kb-kit/skills/`
  instead of `.claude/skills/`.
- `packages/core/src/features/conformance/__tests__/template.test.ts` reads the body guides from
  `plugins/kb-kit/skills/maintain-source/references/body-guides/`.
- The `packages/cli/src/validate-file.ts` header names `plugins/kb-kit/hooks/` as the hook's
  location.
- The root `package.json` has its own name and no `viz` or git hook scripts. The copy leaves out
  kb-template's `scripts/docs/`. kb-template's `visualization/`, `scripts/viz.ts`, and
  `scripts/build-viz-meta.mjs` live in the engine as the `docs-mcp viz` command: the pages are in
  `packages/cli/viz/` and the server is `packages/cli/src/commands/viz.ts`. To run it, enter
  `docs-mcp viz [--port=<n>]` in a workspace and open the URL it prints.

To sync, copy the same paths from a newer kb-template `main`, reapply these changes, and run
`pnpm install`, `pnpm test`, and `pnpm check`. Then update the commit in this section.

## Release a change

To release a change, follow these steps:

1. Raise `version` in both `plugins/kb-kit/.claude-plugin/plugin.json` and
   `plugins/kb-kit/package.json`. The self-test fails when the 2 values differ. Claude Code keeps a
   cached copy of each installed version, so a consumer doesn't receive a change that keeps the
   old version.
2. Run the checks in [Run the checks](#run-the-checks).
3. Merge to `main`.
4. Optional: To tag the release as `kb-kit--vX.Y.Z`, run `claude plugin tag plugins/kb-kit`.
5. Optional: To publish the installer to npm, run `npm publish --access public` in
   `plugins/kb-kit/`.

Consumers pick up the release with their own tools. In Claude Code, run
`claude plugin marketplace update kb-kit`, and then run `claude plugin update kb-kit@kb-kit`. In
other harnesses, run `kb-kit install` again.
