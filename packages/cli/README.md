# @push-based/wikiphant

This package provides the `wikiphant` command of the Wikiphant engine. The engine validates a
knowledge base of Markdown documents in git, indexes it, and serves it to AI agents over the Model
Context Protocol (MCP).

## Run the command

The command needs Node.js 22.18 or later. To start a workspace in an empty folder without
installing the package, use npx:

```bash
npx -y @push-based/wikiphant@1 init
```

To list every command and its options, ask for help:

```bash
npx -y @push-based/wikiphant@1 --help
```

The commands are `init`, `serve`, `check`, `validate`, `graph build`, `upsert`, `viz`, `migrate`,
and `compile`. To print the engine's version, run `wikiphant --version`.

## Use the engine with an AI coding tool

The Wikiphant plugin starts the engine's MCP server and gives the agent the procedures for working
with a knowledge base. For the plugin, the architecture, and the source, see the
[Wikiphant repository](https://github.com/push-based/wikiphant).
