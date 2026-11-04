/**
 * The maintainer server (read + mutate), built over one engine. The entry file
 * server-internal.ts discovers the workspace and connects the transport; everything
 * between "load config" and "connect" lives here so a CLI can serve the same thing.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";
import { getInitiativeSlugs } from "@docs-mcp/core/kernel/fs/walk.js";
import { createTools } from "../tools/index.js";
import { registerResources } from "./resources.js";
import { registerPrompts } from "./prompts.js";
import { typeNames } from "@docs-mcp/core/kernel/config/types.js";

export interface ServerOptions {
  engine: Engine;
  pkg: { name: string; version: string };
}

export function createInternalServer({ engine, pkg }: ServerOptions): McpServer {
  const config = engine.config;

  // Tag vocabularies are declared per-initiative (source/initiatives/<slug>/initiative.json).
  const tagVocabLines = getInitiativeSlugs(engine)
    .map(s => {
      const tags = engine.manifestConfig(s)?.tags ?? [];
      return `  - ${s}: ${tags.length ? tags.join(", ") : "(none defined)"}`;
    })
    .join("\n");

  const server = new McpServer(
    {
      name: pkg.name,
      version: pkg.version,
    },
    {
      instructions: `You are an assistant for managing a documentation workspace.
This workspace uses YAML-frontmatter-driven markdown documents organized into initiatives.

Available document types: ${typeNames(config).join(", ")}

Tag vocabularies are per-initiative (declared in source/initiatives/<slug>/initiative.json):
${tagVocabLines}

Workflow tips:
- Use 'search' to find documents by content, then 'read_document' for full details.
- Use 'list_documents' to browse by type/status/tags.
- Use 'validate' before committing changes to ensure consistency.
- Mutation tools (scaffold, transition) default to dry-run. Pass execute=true to apply.
- Use 'rebuild_graph' after mutations to keep the knowledge graph current.
- Use 'query_graph' for impact analysis and dependency exploration.`,
    },
  );

  for (const tool of createTools(engine)) {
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

  registerResources(server, engine);
  registerPrompts(server, engine);
  return server;
}
