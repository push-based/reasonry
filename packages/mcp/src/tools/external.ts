/**
 * The external server's tool registry: the read-only subset plus report_issue.
 *
 * Kept in its own module, not as a second export of ./index.ts, so that the external
 * server's import graph never includes the maintainer-only tools. `validate` and
 * `rebuild_graph` import the hook loader, and a server that serves foreign
 * repositories must have no path, static or dynamic, to code that executes modules
 * from the workspace it reads (RFC-KI-0038; asserted by scripts/__tests__/boundary.test.ts).
 */

import type { ToolDef } from "../tool-types.js";
import type { Engine } from "@docs-mcp/core/kernel/engine.js";

import { searchTool } from "./search.js";
import { readDocumentTool } from "./read-document.js";
import { listDocumentsTool } from "./list-documents.js";
import { findReferencesTool } from "./find-references.js";
import { queryGraphTool } from "./query-graph.js";
import { getSkillTool } from "./get-skill.js";
import { getConfigTool } from "./get-config.js";
import { getActivationTool } from "./get-activation.js";
import { reportIssueTool } from "./report-issue.js";

/** External tools — read-only subset plus report_issue for consuming agents */
export function createExternalTools(engine: Engine): ToolDef[] {
  return [
    searchTool(engine),
    readDocumentTool(engine),
    listDocumentsTool(engine),
    findReferencesTool(engine),
    queryGraphTool(engine),
    getSkillTool(engine, "external"),
    getConfigTool(engine),
    getActivationTool(engine),
    reportIssueTool(engine),
  ];
}
