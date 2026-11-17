# @push-based/wikiphant-mcp

This package holds the MCP servers of the Wikiphant engine and their tools. The Keeper server
serves the maintainers of a knowledge base, mutations included. The Reader server serves agents
in other projects: they can search and read the documents, and the only change they can make is to
file a report.

To start a server, run `wikiphant serve` or `wikiphant serve --reader` from
[`@push-based/wikiphant`](https://www.npmjs.com/package/@push-based/wikiphant). This package's
exports aren't part of the engine's public contract and can change in any release.

For the source and the architecture, see the
[Wikiphant repository](https://github.com/push-based/wikiphant).
