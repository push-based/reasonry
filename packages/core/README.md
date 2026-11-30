# @push-based/reasonry-core

This package is the core of the Reasonry engine: the workspace configuration, documents,
validation, the graph, search, references, hooks, and the built-in skills. It also ships the
default workspace preset in `examples/default/` and the configuration schema in `schema/`.

To use the engine, run the `reasonry` command from
[`@push-based/reasonry`](https://www.npmjs.com/package/@push-based/reasonry). The engine's public
contract is the MCP tools, the `reasonry` command, the configuration schema, and the workspace
layout. This package's exports aren't part of that contract and can change in any release.

For the source and the architecture, see the
[Reasonry repository](https://github.com/push-based/reasonry).
