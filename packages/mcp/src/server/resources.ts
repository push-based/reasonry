/**
 * MCP resources exposed by the internal server.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { getGraphStatus } from "@docs-mcp/core/features/graph/store.js";

export function registerResources(server: McpServer, engine: Engine): void {
  server.resource(
    "config",
    "docs://config",
    {
      description: "Current workspace configuration — document types, tags, links, search settings.",
      mimeType: "application/json",
    },
    async () => ({
      contents: [
        {
          uri: "docs://config",
          mimeType: "application/json",
          text: JSON.stringify(engine.config, null, 2),
        },
      ],
    }),
  );

  server.resource(
    "graph-status",
    "docs://graph/status",
    {
      description: "Knowledge graph freshness and statistics.",
      mimeType: "application/json",
    },
    async () => ({
      contents: [
        {
          uri: "docs://graph/status",
          mimeType: "application/json",
          text: JSON.stringify(getGraphStatus(engine), null, 2),
        },
      ],
    }),
  );
}
