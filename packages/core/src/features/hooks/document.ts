/**
 * Per-document hook execution, shared by the source validation core and the graph
 * build. Resolves the document's attachments, runs the registered `validate` and
 * `parse` hooks for its doc_type, and returns what each caller needs: the validation
 * core files errors and warnings on the document; the build embeds `ext` on the node
 * and refuses to build on an error.
 *
 * Pure of engine state: the caller supplies the initiative directory and the workspace
 * root, so this module never consults the config or the process.
 */

import type { AttachmentRecord, Frontmatter } from "../../kernel/types.js";
import {
  frozenClone,
  hooksFor,
  runParseHook,
  runValidateHook,
  type HookContext,
  type HookRegistry,
} from "./contract.js";
import { resolveAttachments } from "./attachments.js";

export interface NodeExt {
  parsed?: Record<string, unknown>;
  attachments?: Record<string, AttachmentRecord>;
}

export interface DocumentHookInput {
  frontmatter: Frontmatter;
  body: string;
  /** Absolute path of the document. */
  docPath: string;
  /** Workspace-relative path of the document (what issues and nodes carry). */
  relPath: string;
  /** Absolute path of the document's initiative directory; null when the frontmatter names none. */
  initiativeRoot: string | null;
  workspaceRoot: string;
  hooks?: HookRegistry;
  committable?: (absPath: string) => boolean;
}

export interface DocumentHookOutput {
  /** Present only when the document has parsed data or attachments. */
  ext?: NodeExt;
  /** Resolved absolute paths of the loaded attachments. */
  attachmentPaths: string[];
  errors: string[];
  warnings: string[];
}

export function runDocumentHooks(input: DocumentHookInput): DocumentHookOutput {
  const { frontmatter: fm } = input;
  const errors: string[] = [];
  const warnings: string[] = [];
  let attachments: Record<string, AttachmentRecord> = {};
  let attachmentPaths: string[] = [];

  if (fm.attachments !== undefined) {
    if (input.initiativeRoot === null) {
      errors.push("attachments require the document to declare its initiative");
    } else {
      const resolved = resolveAttachments({
        docPath: input.docPath,
        frontmatter: fm,
        initiativeRoot: input.initiativeRoot,
        workspaceRoot: input.workspaceRoot,
        committable: input.committable,
      });
      errors.push(...resolved.errors);
      attachments = resolved.attachments;
      attachmentPaths = resolved.paths;
    }
  }

  let parsed: Record<string, unknown> | undefined;
  const docHooks = hooksFor(input.hooks, fm.initiative, fm.doc_type);
  if (docHooks) {
    const ctx: HookContext = {
      docType: fm.doc_type as string,
      id: typeof fm.id === "string" ? fm.id : "?",
      path: input.relPath,
      initiative: fm.initiative as string,
      workspaceRoot: input.workspaceRoot,
      attachments: frozenClone(attachments),
    };
    if (docHooks.validate) {
      const r = runValidateHook(docHooks.validate, fm, ctx);
      errors.push(...r.errors);
      warnings.push(...r.warnings);
    }
    if (docHooks.parse) {
      try {
        const first = runParseHook(docHooks.parse, input.body, fm, ctx);
        // The contract requires deterministic output: graph.json must not churn
        // between rebuilds of the same input. Two runs are cheap; a diff is an error.
        const second = runParseHook(docHooks.parse, input.body, fm, ctx);
        if (JSON.stringify(first) !== JSON.stringify(second)) {
          errors.push(
            `hook parse (${ctx.docType}): output differs between two runs on the same input (parse hooks must be deterministic)`,
          );
        } else {
          parsed = first;
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
  }

  const out: DocumentHookOutput = { attachmentPaths, errors, warnings };
  if (parsed !== undefined || Object.keys(attachments).length > 0) {
    const ext: NodeExt = {};
    if (parsed !== undefined) ext.parsed = parsed;
    if (Object.keys(attachments).length > 0) ext.attachments = attachments;
    out.ext = ext;
  }
  return out;
}
