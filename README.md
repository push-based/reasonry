# kb-kit

kb-kit packages the procedures that run a docs-mcp knowledge base: 13 skills, 9 read-only corpus
audit agents, and a hook that validates each corpus file after an agent edits it. Claude Code
installs kb-kit as a plugin. Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, and Kiro install
it with the `kb-kit` command.

kb-kit works in a workspace built from [kb-template](https://github.com/push-based/kb-template).
The agents call that workspace's docs-mcp server, and the hook runs its write-time validator.

## Install

To install kb-kit for one project in Claude Code, add this repository as a marketplace and install
the plugin with project scope:

```bash
claude plugin marketplace add push-based/kb-kit
```

```bash
claude plugin install kb-kit@kb-kit --scope project
```

For other harnesses, the skills-only route, and the move from `.claude/` copies, see the
[kb-kit plugin README](plugins/kb-kit/README.md).

## Skills

Each skill runs as `/kb-kit:SKILL_NAME`. The skills cover the life of a knowledge base, from a new
initiative to the files that other agents consume:

- `bootstrap-initiative`: Stand up a new initiative after an interview about its purpose, scope,
  owners, and vocabulary.
- `research-topic`: Turn a topic into a decision-shaped brief, then settle its open axes one human
  answer at a time.
- `maintain-source`: Create, transition, delete, and consolidate ADRs, RFCs, and evidence files, and
  process raw material.
- `maintain-wiki`: Build, refresh, and prune the generated wiki.
- `triage-open-decisions`: Give each open RFC and draft ADR a disposition backed by quotes.
- `discover-initiative-synthesis`: Find the documents an initiative implies but never wrote.
- `scan-cross-initiative-links`: Find missing links between documents in different initiatives.
- `lint-knowledge-base`: Audit source documents, the wiki, agent artifacts, and the workspace's own
  skills in one sweep.
- `migrate-initiative`: Bring an initiative written against an older docs-mcp schema up to date.
- `author-output-document`: Write long-form documents in `output/documents/` from the corpus.
- `author-agent-artifact`: Write agent rules, skills, and sub-agents in `output/ai/` from the corpus.
- `build-okf-bundle`: Build an Open Knowledge Format bundle for a consumer project.
- `generate-kb-activation`: Generate the always-on rules file that connects a consumer project to
  the knowledge base.

## Agents

The skills dispatch 9 read-only agents. None of them edits a file:

- `corpus-claim-auditor`: Finds every place that states a count, status, or named fact, and flags
  the places that drifted.
- `corpus-contradiction-auditor`: Finds live documents that prescribe conflicting values or rules.
- `corpus-redundancy-scanner`: Groups documents that can merge with little loss.
- `cross-initiative-link-scanner`: Proposes links between documents in different initiatives.
- `document-self-consistency-reader`: Checks one document against itself.
- `initiative-synthesis-scanner`: Finds clusters of documents that imply a missing document.
- `open-decision-triager`: Reads one batch of open decisions and everything that cites them.
- `raw-intake-triager`: Turns one transcript or note into an extraction plan.
- `wiki-staleness-scanner`: Flags wiki pages that cite superseded or missing sources.

## Repository layout

The repository holds one plugin and the marketplace file that lists it:

- `.claude-plugin/marketplace.json`: The marketplace, named `kb-kit`.
- `plugins/kb-kit/skills/`: The skills.
- `plugins/kb-kit/agents/`: The agents.
- `plugins/kb-kit/hooks/`: The post-edit validation hook and its registration.
- `plugins/kb-kit/bin/kb-kit.mjs`: The installer for other harnesses, packaged for npm as
  `@push-based/kb-kit`.

To change kb-kit, see [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

kb-kit is released under the [MIT License](LICENSE).
