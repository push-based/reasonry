/**
 * Changelog library — append dated entries to initiative changelogs.
 *
 * Extracted from scripts/append-changelog.ts for programmatic reuse.
 */

import { readFile, writeFile } from "node:fs/promises";
import { today } from "../utils.js";
import { changelogFile } from "../config/layout.js";
import { getInitiativeSlugs, fileExists } from "../fs/walk.js";
import type { Engine } from "../engine.js";

/**
 * Append a dated entry to an initiative's changelog.md.
 */
export async function appendChangelog(
  engine: Engine,
  slug: string,
  msg: string,
  opts: { date?: string } = {},
): Promise<string> {
  const slugs = getInitiativeSlugs(engine);
  if (!slugs.includes(slug)) {
    throw new Error(`Unknown initiative: "${slug}". Expected: ${slugs.join(", ")}`);
  }

  const changelogPath = changelogFile(engine.sourceRoot, slug);

  if (!(await fileExists(changelogPath))) {
    throw new Error(`Changelog not found: ${changelogPath}`);
  }

  const dateStr = opts.date || today();
  const entry = `- ${dateStr} — ${msg}`;

  const content = await readFile(changelogPath, "utf-8");

  const unreleasedMatch = content.match(/^(## Unreleased\s*\n)/m);

  let newContent: string;

  if (unreleasedMatch) {
    const insertPos = unreleasedMatch.index! + unreleasedMatch[0].length;
    newContent = content.slice(0, insertPos) + entry + "\n" + content.slice(insertPos);
  } else {
    const headerEnd = content.indexOf("\n\n");
    if (headerEnd !== -1) {
      newContent = content.slice(0, headerEnd + 2) + "## Unreleased\n" + entry + "\n\n" + content.slice(headerEnd + 2);
    } else {
      newContent = content + "\n\n## Unreleased\n" + entry + "\n";
    }
  }

  await writeFile(changelogPath, newContent, "utf-8");
  return changelogPath;
}
