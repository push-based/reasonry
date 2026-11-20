/**
 * The maintainer server (read + mutate), built over one engine. The entry file
 * server-keeper.ts discovers the workspace and connects the transport; everything
 * between "load config" and "connect" lives here so a CLI can serve the same thing.
 */

import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";
import { createTools } from "../tools/index.js";
import { registerPrompts } from "./prompts.js";
import { workspaceNote } from "./workspace-note.js";
import { typeNames } from "@push-based/wikiphant-core/kernel/config/types.js";

export interface ServerOptions {
  engine: Engine;
  pkg: { name: string; version: string };
  /** The folder the server started in, when it can differ from the workspace. */
  startDir?: string;
}

export function createKeeperServer({ engine, pkg, startDir }: ServerOptions): McpServer {
  const config = engine.config;

  const server = new McpServer(
    {
      name: pkg.name,
      version: pkg.version,
    },
    {
      instructions: `You are an assistant for managing a documentation workspace.
This workspace uses YAML-frontmatter-driven markdown documents organized into initiatives.

Available document types: ${typeNames(config).join(", ")}

Call 'get_config' for the types, their statuses and ID rules, and the initiatives; pass an
initiative to get its manifest, including its tag vocabulary.

Before you read, load the 'corpus-navigation' skill with 'get_skill'. Before you change the
corpus, load 'corpus-maintenance': it says which tool does what and what to ask first.

Workflow tips:
- Use 'search' to find documents by content, then 'read_document' for full details.
- Use 'list_documents' to browse by type/status/tags.
- Use 'validate' before committing changes to ensure consistency.
- Mutation tools (scaffold, transition) default to dry-run. Pass execute=true to apply.
- Use 'rebuild_graph' after mutations to keep the knowledge graph current.
- Use 'query_graph' for impact analysis and dependency exploration.${workspaceNote(startDir, engine.root)}`,
    },
  );

  for (const tool of createTools(engine)) {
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

  registerPrompts(server, engine);
  return server;
}
