/**
 * The consumer server (read-only plus report_issue), built over one engine. It never
 * imports the hook loader: a server that serves foreign repositories must have no path
 * to code that executes modules from the workspace it reads (scripts/__tests__/boundary.test.ts).
 */

import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { createReaderTools } from "../tools/reader.js";
import { workspaceNote } from "./workspace-note.js";

export interface ReaderServerOptions {
  engine: Engine;
  pkg: { name: string; version: string };
  /** The folder the server started in, when it can differ from the workspace. */
  startDir?: string;
}

export function createReaderServer({ engine, pkg, startDir }: ReaderServerOptions): McpServer {
  const server = new McpServer(
    {
      name: `${pkg.name}-reader`,
      version: pkg.version,
    },
    {
      instructions: `You have access to a curated documentation knowledge base.

Use these tools to find architecture rules, implementation patterns, and decision context:
- 'get_skill' — load procedural guidance on how to reason about this corpus (call with no args to list skills; start here when new)
- 'get_config' — the document types, their statuses and ID rules, and the initiatives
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

Wiki pages (IDs starting with 'wiki/') are synthesized summaries. Source documents (DEC-*, Q-*, EVID-*) are the governed record.${workspaceNote(startDir, engine.root)}`,
    },
  );

  for (const tool of createReaderTools(engine)) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: z.object(tool.schema),
        annotations: tool.annotations,
      },
      tool.handler,
    );
  }

  return server;
}
