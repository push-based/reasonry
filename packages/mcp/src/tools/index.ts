import type { ToolDef } from "../tool-types.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";

// Read-only tools
import { searchTool } from "./search.js";
import { readDocumentTool } from "./read-document.js";
import { listDocumentsTool } from "./list-documents.js";
import { findReferencesTool } from "./find-references.js";
import { auditValuesTool } from "./audit-values.js";
import { queryGraphTool } from "./query-graph.js";
import { validateTool } from "./validate.js";
import { getSkillTool } from "./get-skill.js";
import { getConfigTool } from "./get-config.js";

// Mutation tools
import { scaffoldDocumentTool } from "./scaffold-document.js";
import { upsertDocumentTool } from "./upsert-document.js";
import { transitionStatusTool } from "./transition-status.js";
import { rebuildGraphTool } from "./rebuild-graph.js";
import { reportIssueTool } from "./report-issue.js";
import { recoverInitiativeTool } from "./recover-initiative.js";
import { scaffoldInitiativeTool } from "./scaffold-initiative.js";

export type { ToolDef } from "../tool-types.js";

/** The maintainer surface: every tool, bound to one engine. */
export function createTools(engine: Engine): ToolDef[] {
  return [
    searchTool(engine),
    readDocumentTool(engine),
    listDocumentsTool(engine),
    findReferencesTool(engine),
    auditValuesTool(engine),
    queryGraphTool(engine),
    validateTool(engine),
    getSkillTool(engine),
    getConfigTool(engine),
    scaffoldDocumentTool(engine),
    // Create or update from structured input, validated before the write; the
    // scaffold stays as the bare "give me a numbered template" path.
    upsertDocumentTool(engine),
    transitionStatusTool(engine),
    rebuildGraphTool(engine),
    // The maintainer surface can create decision/question/evidence via scaffold but had no way to
    // create the fourth document type, so a contradiction found during a challenge gate
    // had to be hand-written from a template that duplicated this tool's own output.
    // reports/ is a directory this surface already owns — review-reports triages it.
    reportIssueTool(engine),
    recoverInitiativeTool(engine),
    scaffoldInitiativeTool(engine),
  ];
}

// The Reader registry lives in ./reader.ts so the Reader server's import graph
// never includes validate/rebuild_graph (they import the hook loader). Re-exported
// here for callers that hold only this module.
export { createReaderTools } from "./reader.js";
