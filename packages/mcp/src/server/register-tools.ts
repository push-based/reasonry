import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ToolDef } from "../tool-types.js";

const WIDGET_MIME_TYPE = "text/html;profile=mcp-app";

/**
 * Register each tool and, for a tool with a widget, the `ui://` resource that holds it. A host
 * without MCP Apps support ignores `_meta.ui` and reads the tool's text result as before.
 */
export function registerTools(server: McpServer, tools: ToolDef[]): void {
  for (const tool of tools) {
    const { ui } = tool;
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: z.object(tool.schema),
        annotations: tool.annotations,
        // The flat key is the earlier form of the same link; hosts of that era read only it.
        ...(ui && { _meta: { ui: { resourceUri: ui.resourceUri }, "ui/resourceUri": ui.resourceUri } }),
      },
      tool.handler,
    );
    if (ui) {
      server.registerResource(`${tool.name}-widget`, ui.resourceUri, { mimeType: WIDGET_MIME_TYPE }, () => ({
        contents: [{ uri: ui.resourceUri, mimeType: WIDGET_MIME_TYPE, text: ui.html }],
      }));
    }
  }
}
