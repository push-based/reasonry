/**
 * `upsert --spec=<file> [--execute]` — create or update one document from a JSON
 * request, the same request the `upsert_document` tool takes:
 *
 *   { "id"?, "type"?, "name"?, "initiative"?, "title"?, "frontmatter"?, "sections"?, "data"? }
 *
 * Without `--execute` it previews. The candidate is validated like `check`; errors
 * refuse the write and exit 1. Instance hooks load per call, so a `format` hook
 * renders `data` and a `validate` hook gates the result.
 */

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { upsertDocument, type UpsertOptions } from "@push-based/wikiphant-core/features/documents/upsert.js";
import { loadWorkspaceHooks } from "@push-based/wikiphant-host/hooks-loader.js";
import { createEngineFromDir } from "@push-based/wikiphant-host/engine.js";
import { formatUpsertResult } from "@push-based/wikiphant-mcp/tools/upsert-document.js";
import type { CliIo } from "../main.js";

const FIELDS = new Set(["id", "type", "name", "initiative", "title", "frontmatter", "sections", "data"]);

export async function run(args: string[], io: CliIo): Promise<number> {
  let values: { spec?: string; execute?: boolean; config?: string };
  try {
    ({ values } = parseArgs({
      args,
      options: { spec: { type: "string" }, execute: { type: "boolean" }, config: { type: "string" } },
      strict: true,
    }));
  } catch (err) {
    console.error(`wikiphant upsert: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
  if (!values.spec) {
    console.error(
      "wikiphant upsert: --spec=<file> is required (a JSON request: id | type + initiative + title, frontmatter, sections, data)",
    );
    return 2;
  }

  let spec: unknown;
  try {
    spec = JSON.parse(await readFile(resolve(io.cwd, values.spec), "utf-8"));
  } catch (err) {
    console.error(
      `wikiphant upsert: could not read ${values.spec}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 2;
  }
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    console.error("wikiphant upsert: the spec must be a JSON object");
    return 2;
  }
  const unknown = Object.keys(spec).filter(k => !FIELDS.has(k));
  if (unknown.length) {
    console.error(`wikiphant upsert: unknown spec key "${unknown[0]}" (known: ${[...FIELDS].join(", ")})`);
    return 2;
  }

  try {
    const engine = createEngineFromDir(io.cwd, { configPath: values.config });
    const { registry, committable, warnings } = await loadWorkspaceHooks(engine);
    const result = await upsertDocument(engine, {
      ...(spec as UpsertOptions),
      execute: values.execute === true,
      hooks: registry,
      committable,
    });
    console.log(formatUpsertResult(result, warnings));
    return result.errors.length ? 1 : 0;
  } catch (err) {
    console.error(`wikiphant upsert: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
}
