# @docs-mcp/mcp

This package holds the MCP servers of the docs-mcp engine and their tools. The internal server
serves the maintainers of a knowledge base, mutations included. The external server serves agents
in other projects: they can search and read the documents, and the only change they can make is to
file a report.

To start a server, run `docs-mcp serve` or `docs-mcp serve --external` from
[`@docs-mcp/cli`](https://www.npmjs.com/package/@docs-mcp/cli). This package's exports aren't part
of the engine's public contract and can change in any release.

For the source and the architecture, see the
[Wikiphant repository](https://github.com/push-based/wikiphant).
