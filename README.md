# kb-kit

This repository holds the docs-mcp engine and kb-kit, the plugin that runs a docs-mcp knowledge base.
The engine checks and serves the corpus: ADRs, RFCs, evidence, reports, and a wiki of Open Knowledge
Format concepts. kb-kit holds the procedures: 6 skills and the briefs they hand to subagents. Claude
Code installs kb-kit as a plugin, and Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, and Kiro
install it with the `kb-kit` command.

## Install

To install kb-kit for one project in Claude Code, add this repository as a marketplace and install
the plugin with project scope:

```bash
claude plugin marketplace add push-based/kb-kit
```

```bash
claude plugin install kb-kit@kb-kit --scope project
```

For other harnesses, see the [kb-kit plugin README](plugins/kb-kit/README.md). To start a new
workspace, run `docs-mcp init` in an empty folder.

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

## Repository layout

The repository has three parts:

- `packages/`: the docs-mcp engine, in five packages: `core`, `host`, `mcp`, `cli`, and
  `test-utils`.
- `plugins/kb-kit/`: the plugin. `skills/` holds the skills and their briefs, `bin/kb-kit.mjs` is the
  installer for other harnesses, and `.mcp.json` starts the engine.
- `evals/workspace/`: a knowledge base with a fictional corpus that the evals run in.

The marketplace file `.claude-plugin/marketplace.json` lists the plugin. To change the engine or
the plugin, see [`CONTRIBUTING.md`](CONTRIBUTING.md). For how the engine, the plugin, and a
workspace divide the work, see [`ARCHITECTURE.md`](ARCHITECTURE.md).

## License

kb-kit is released under the [MIT License](LICENSE).
