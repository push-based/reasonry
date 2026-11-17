/**
 * The public surface of the MCP layer — what `@push-based/wikiphant-mcp` exports: the two server
 * factories, the tool registries, and the tool contract. A sanctioned barrel; no file
 * inside this repository imports from it.
 */

export { createKeeperServer, type ServerOptions } from "./server/keeper.js";
export { createReaderServer, type ReaderServerOptions } from "./server/reader.js";
export { createTools } from "./tools/index.js";
export { createReaderTools } from "./tools/reader.js";
export { defineTool, type ToolDef, type ToolResult, type ToolAnnotations } from "./tool-types.js";
