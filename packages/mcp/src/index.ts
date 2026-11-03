/**
 * The public surface of the MCP layer — what `@docs-mcp/mcp` exports: the two server
 * factories, the tool registries, and the tool contract. A sanctioned barrel; no file
 * inside this repository imports from it.
 */

export { createInternalServer, type ServerOptions } from "./server/internal.js";
export { createExternalServer, type ExternalServerOptions } from "./server/external.js";
export { createTools } from "./tools/index.js";
export { createExternalTools } from "./tools/external.js";
export { defineTool, type ToolDef, type ToolResult, type ToolAnnotations } from "./tool-types.js";
export { createLogger, resolveGitUser, withLogging, type Logger } from "./server/logger.js";
