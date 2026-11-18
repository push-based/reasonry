/**
 * Agent-filed issue reports (RPT) — drift, contradiction, or missing evidence
 * against one or more existing source documents. Dry-run by default.
 */

import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { REPORT_TYPES, REPORT_ID_PATTERN } from "../../kernel/doc/constants.js";
import { today, toKebab } from "../../kernel/utils.js";
import { findFileById } from "../../kernel/fs/walk.js";
import type { Engine } from "../../kernel/engine.js";
import { yamlString } from "../../kernel/md/yaml.js";
import { invalidateCache } from "./store.js";
import { RESOLUTION_PLACEHOLDER } from "./transition.js";
import { invalidateIndex } from "../search/search.js";
import { MAX_MINT_ATTEMPTS, withMintLock, isEexist, scanForHighestId } from "./mint.js";
import { initialStatus } from "../../kernel/config/types.js";

export type ReportIssueType = "drift" | "contradiction" | "missing-evidence";

export interface ReportIssueOptions {
  type: ReportIssueType;
  related_sources: string[];
  description: string;
  context?: string;
  reporter?: string;
  execute?: boolean;
}

export interface ReportIssueResult {
  report_id: string;
  path: string;
  content: string;
  executed: boolean;
}

async function reportIssueCore(engine: Engine, opts: ReportIssueOptions): Promise<ReportIssueResult> {
  const { type: reportType, related_sources, description, reporter = "unknown", execute = false } = opts;
  const contextText = opts.context ?? null;

  // Validate report type
  const validTypes = REPORT_TYPES as readonly string[];
  if (!validTypes.includes(reportType)) {
    throw new Error(`INVALID_REPORT_TYPE: "${reportType}" is not one of: ${REPORT_TYPES.join(", ")}`);
  }

  // Validate related_sources is non-empty
  if (!related_sources || related_sources.length === 0) {
    throw new Error("related_sources must contain at least one source document ID");
  }

  // Validate each related_source resolves to an existing document
  const invalidIds: string[] = [];
  const resolvedDocs: Array<{ id: string; initiative?: string }> = [];
  for (const srcId of related_sources) {
    const doc = await findFileById(engine, srcId);
    if (!doc) {
      invalidIds.push(srcId);
    } else {
      resolvedDocs.push({ id: srcId, initiative: doc.frontmatter.initiative });
    }
  }
  if (invalidIds.length > 0) {
    throw new Error(
      `INVALID_SOURCE_ID: The following IDs do not resolve to existing documents: ${invalidIds.join(", ")}`,
    );
  }

  // Determine initiative from related sources
  const initiatives = new Set(resolvedDocs.map(d => d.initiative).filter(Boolean));
  const initiative = initiatives.size === 1 ? [...initiatives][0]! : "cross-initiative";

  const reportsDir = engine.reportsRoot;

  // Build report type label for title
  const typeLabels: Record<string, string> = {
    drift: "Drift",
    contradiction: "Contradiction",
    "missing-evidence": "Missing Evidence",
  };
  const typeLabel = typeLabels[reportType] ?? reportType;
  const title = `${typeLabel} Report: ${related_sources[0]}`;

  // Build frontmatter
  const firstSourceKebab = toKebab(related_sources[0]);
  const dateStr = today();
  const relatedSourcesYaml = related_sources.map(s => `  - ${s}`).join("\n");

  // Build body
  const contextSection = contextText ? `\n## Context\n\n${contextText}\n` : "";

  // RPT IDs are derived by the same scan-and-increment as decision/question/evidence, so they carry
  // the same race — see withMintLock. File name: RPT-NNNN-<first-source-id>-<type>.md
  async function mint(floor: number): Promise<ReportIssueResult & { num: number; absPath: string }> {
    const highest = Math.max(await scanForHighestId(reportsDir, REPORT_ID_PATTERN), floor);
    const num = highest + 1;
    const reportId = `RPT-${String(num).padStart(4, "0")}`;
    const absPath = join(reportsDir, `${reportId}-${firstSourceKebab}-${reportType}.md`);
    const content = `---
doc_type: report
id: ${reportId}
title: ${yamlString(title)}
report_type: ${reportType}
status: ${initialStatus(engine.config, "report") ?? "open"}
date: ${dateStr}
reporter: ${yamlString(reporter)}
initiative: ${yamlString(initiative)}
related_sources:
${relatedSourcesYaml}
---

# ${title}

## Observation

${description}
${contextSection}
## Resolution

${RESOLUTION_PLACEHOLDER}
`;
    return { report_id: reportId, path: engine.relativePath(absPath), content, executed: false, num, absPath };
  }

  // Dry run predicts an ID without reserving it; repeated previews return the same one.
  if (!execute) {
    const { num: _num, absPath: _absPath, ...preview } = await mint(0);
    return preview;
  }

  // Only now, on execute, create the directory — a dry run must leave the filesystem alone.
  await mkdir(reportsDir, { recursive: true });
  return withMintLock(async () => {
    let floor = 0;
    for (let attempt = 0; attempt < MAX_MINT_ATTEMPTS; attempt++) {
      const { num, absPath, ...candidate } = await mint(floor);
      try {
        await writeFile(absPath, candidate.content, { encoding: "utf-8", flag: "wx" });
        return { ...candidate, executed: true };
      } catch (err) {
        if (!isEexist(err)) throw err;
        floor = num;
      }
    }
    throw new Error(
      `Could not mint a free RPT ID after ${MAX_MINT_ATTEMPTS} attempts — another writer is racing this report.`,
    );
  });
}

export async function reportIssue(engine: Engine, opts: ReportIssueOptions): Promise<ReportIssueResult> {
  const result = await reportIssueCore(engine, opts);
  if (result.executed) {
    invalidateCache(engine);
    invalidateIndex(engine);
  }
  return result;
}
