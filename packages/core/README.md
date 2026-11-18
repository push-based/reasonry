# @push-based/wikiphant-core

This package is the core of the Wikiphant engine: the workspace configuration, documents,
validation, the graph, search, references, hooks, and the built-in skills. It also ships the
default workspace preset in `examples/default/` and the configuration schema in `schema/`.

To use the engine, run the `wikiphant` command from
[`@push-based/wikiphant`](https://www.npmjs.com/package/@push-based/wikiphant). The engine's public
contract is the MCP tools, the `wikiphant` command, the configuration schema, and the workspace
layout. This package's exports aren't part of that contract and can change in any release.

For the source and the architecture, see the
[Wikiphant repository](https://github.com/push-based/wikiphant).
