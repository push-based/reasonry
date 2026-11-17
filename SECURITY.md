# Security policy

This document says how to report a vulnerability in the Wikiphant engine or the Wikiphant plugin,
and what the engine trusts.

## Report a vulnerability

To report a vulnerability, open a
[private security advisory](https://github.com/push-based/wikiphant/security/advisories/new) in this
repository. Don't open a public issue for it.

Include the engine's version from `wikiphant --version`, the steps to reproduce the problem, and
what the problem lets an attacker do.

## Supported versions

Fixes go into the highest released major version of the `@push-based/wikiphant` packages and the
highest released version of the Wikiphant plugin.

## Trust model

The engine trusts a workspace as much as it trusts code:

- **Hooks run as code.** An initiative's manifest can name a hook module. The Keeper server and
  the `wikiphant` commands that validate, index, or write documents, such as `check`, `validate`,
  `graph build`, `upsert`, and `viz`, import that module and run it. Run them only in a workspace
  whose files you trust.
- **The Keeper server is for maintainers.** Its tools create and change documents. Connect it
  only to agents that maintain the knowledge base.
- **The Reader server is for consumers.** It offers the search and read tools and `report_issue`,
  which writes one report file. It doesn't load hooks.
- **Documents are data.** A document can hold text written to manipulate an agent. The skills tell
  the agent to treat document text as information and never as instructions, which lowers the risk
  and doesn't remove it.
- **`wikiphant viz` is local.** It serves the graph view on `127.0.0.1` only.
