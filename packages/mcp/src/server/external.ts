/**
 * The consumer server (read-only plus report_issue), built over one engine. It never
 * imports the hook loader: a server that serves foreign repositories must have no path
 * to code that executes modules from the workspace it reads (scripts/__tests__/boundary.test.ts).
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { withLogging, type Logger } from "./logger.js";
import { createExternalTools } from "../tools/external.js";

export interface ExternalServerOptions {
  engine: Engine;
  pkg: { name: string; version: string };
  logger: Logger;
}

export function createExternalServer({ engine, pkg, logger }: ExternalServerOptions): McpServer {
  const server = new McpServer(
    {
      name: `${pkg.name}-external`,
      version: pkg.version,
    },
    {
      instructions: `You have access to a curated documentation knowledge base.

Use these tools to find architecture rules, implementation patterns, and decision context:
- 'get_skill' — load procedural guidance on how to reason about this corpus (call with no args to list skills; start here when new)
- 'search' — find documents by content (fuzzy full-text search)
- 'read_document' — read a document by ID (returns frontmatter + body)
- 'list_documents' — browse documents by type, status, or tags
- 'find_references' — find what references a document or list orphans
- 'query_graph' — explore document relationships (ancestors, descendants, impact)

Workflow:
1. Call 'get_skill' (no args) to see available reasoning guides; load 'corpus-navigation' first
2. Use 'search' or 'list_documents' to find relevant documents
3. Use 'read_document' to get full content
4. Use 'query_graph' for impact analysis when needed

Wiki pages (IDs starting with 'wiki/') are synthesized summaries. Source documents (ADR-*, RFC-*, EVID-*) are the governed record.`,
    },
  );

  for (const tool of createExternalTools(engine).map(withLogging(logger))) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.schema,
        annotations: tool.annotations,
      },
      tool.handler,
    );
  }

  return server;
}
