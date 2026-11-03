/**
 * The public surface of the core — what `@docs-mcp/core` exports.
 *
 * One of the sanctioned barrels (with host, mcp, cli, and the eval adapter); the house
 * rule everywhere else is to import the module you mean by its explicit path, and no
 * file inside this repository may import from here (asserted by
 * scripts/__tests__/boundary.test.ts). Adding an export is a minor version; removing
 * one is a major.
 */

// The engine handle
export { createEngine, type Engine, type EngineOptions } from "./kernel/engine.js";

// The instance hook contract (RFC-KI-0038)
export * from "./features/hooks/contract.js";
export {
  resolveAttachments,
  declaredAttachmentPaths,
  mediaTypeFor,
  MAX_ATTACHMENT_BYTES,
  DEFAULT_MEDIA_TYPE,
} from "./features/hooks/attachments.js";

// Configuration
export {
  DocsMcpConfigSchema,
  InitiativeConfigSchema,
  type DocsMcpConfig,
  type InitiativeConfig,
  type SearchConfig,
} from "./kernel/config/schema.js";
export { resolveConfig, type ResolvedConfig } from "./kernel/config/resolve.js";
export type { InitiativeConfigLoad, InitiativeConfigState } from "./kernel/config/manifest.js";

// Document and graph types
export type {
  Frontmatter,
  ParsedDocument,
  GraphFile,
  GraphNode,
  GraphEdge,
  GraphMeta,
  DocType,
} from "./kernel/types.js";

// Read entry points
export { buildGraphCore, rebuildGraph, type BuildGraphOptions } from "./features/graph/build.js";
export { graphCore, queryGraph } from "./features/graph/query.js";
export { getGraphStatus, loadGraph } from "./features/graph/store.js";
export { validate, type ValidationResult, type ValidateOptions } from "./features/validate/run.js";
export { validateSourceDocument, type DocumentValidation } from "./features/validate/source.js";

// Write entry points
export { upsertDocument, type UpsertOptions, type UpsertResult } from "./features/documents/upsert.js";
export {
  validateSourceCore,
  type SourceValidationResult,
  type SourceValidationIssue,
} from "./features/validate/source.js";
export { validateWikiCore, type WikiValidationResult, type WikiValidationIssue } from "./features/validate/wiki.js";
export { validateXrefsCore, type XrefValidationResult, type XrefIssue } from "./features/validate/xrefs.js";
export {
  validateInitiativeCore,
  type InitiativeValidationResult,
  type InitiativeValidationIssue,
} from "./features/validate/initiative.js";
export { refsCore, orphansCore, type RefsResult, type OrphanResult } from "./features/refs/refs.js";
export { lookupCore, type LookupResult } from "./features/documents/lookup.js";
export { getAllDocuments, getDocumentById, type DocumentEntry } from "./features/documents/store.js";
export { search, type SearchResult, type SearchOptions } from "./features/search/search.js";
