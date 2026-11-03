/**
 * ID minting — the scan-and-increment sequence every document type shares, and the
 * in-process lock that makes it safe.
 *
 * IDs are DERIVED, not reserved: a mint scans for the highest existing number and
 * adds one. That read-then-write is only correct if nothing else mints in between —
 * two concurrent scaffolds both see highest=20 and both mint 0021, which either
 * silently overwrites the first file (same title, same filename) or leaves two
 * documents declaring the same `id` (different titles), a corruption only
 * validate() notices, after the fact.
 *
 * The concurrency that actually happens here is in-process: several mutation calls
 * issued together interleave as promises on one event loop. Chaining them makes
 * scan→write atomic for that case. The `wx` write flag and retry at each call site
 * are the backstop for what a lock cannot see — a second server process, or a file
 * dropped in by hand.
 *
 * The chain is module-level and therefore shared by EVERY minting caller (scaffold
 * and report alike). Splitting it into a per-module lock would let an ADR scaffold
 * and an RPT report interleave their scans, which is the exact race it exists to
 * prevent.
 */

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { SKIP_FILES } from "../../kernel/doc/constants.js";
import { parseFrontmatter } from "../../kernel/md/frontmatter.js";

export const MAX_MINT_ATTEMPTS = 5;

let mintChain: Promise<unknown> = Promise.resolve();

export function withMintLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = mintChain.then(fn, fn);
  // A failed mint must not poison the chain for the next caller.
  mintChain = run.catch(() => undefined);
  return run;
}

/** True for the "path already exists" failure of an exclusive (`wx`) write. */
export function isEexist(err: unknown): boolean {
  return (err as NodeJS.ErrnoException)?.code === "EEXIST";
}

/**
 * Highest sequence number matching `pattern` anywhere under `dir` — read from both
 * the file name and the frontmatter `id`, so a renamed file still holds its number.
 */
export async function scanForHighestId(dir: string, pattern: RegExp): Promise<number> {
  let highest = 0;
  async function scan(d: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = join(d, entry.name);
      if (entry.isDirectory()) {
        await scan(fullPath);
        continue;
      }
      if (!entry.name.endsWith(".md") || SKIP_FILES.test(entry.name)) continue;
      const fnMatch = entry.name.match(pattern);
      if (fnMatch) highest = Math.max(highest, parseInt(fnMatch[1], 10));
      try {
        // Read the id from the parsed frontmatter block only, at any key position — not a
        // regex that requires `id:` on a non-first line and would otherwise read an `id:`
        // out of a fenced code block in the body and raise the ID floor.
        const fm = parseFrontmatter(await readFile(fullPath, "utf-8"));
        const id = typeof fm?.id === "string" ? fm.id : null;
        if (id) {
          const idMatch = id.match(pattern);
          if (idMatch) highest = Math.max(highest, parseInt(idMatch[1], 10));
        }
      } catch {
        /* skip unreadable */
      }
    }
  }
  await scan(dir);
  return highest;
}
