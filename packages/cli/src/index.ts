/**
 * The public surface of the CLI — what `@docs-mcp/cli` exports: the dispatcher, for an
 * embedder that wants to run a command in-process. A sanctioned barrel.
 */

export { main, USAGE, type CliIo } from "./main.js";
