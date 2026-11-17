/**
 * Git-backed helpers the host layer supplies to the core as plain values.
 *
 * The core never shells out. Where a core rule needs to know what git would commit
 * (attachments and hook modules), the host builds a predicate here and
 * passes it down. Outside a git work tree there is no commit boundary to enforce, so
 * the predicate is absent and the caller prints one warning instead.
 */

import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Paths, relative to `root`, that git would let you commit from there: tracked, or
 * untracked and not ignored. Throws when `root` is not inside a work tree. Run from a
 * subdirectory, `git ls-files` lists only that subtree, relative to it.
 */
export function gitVisibleFiles(root: string): Set<string> {
  const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
  });
  return new Set(out.split("\0").filter(Boolean));
}

export const NOT_A_WORK_TREE_WARNING =
  "not a git work tree; the attachment tracking rule (a file git would not commit is an error) is not enforced";

export interface Committable {
  /** Absent when the directory is not inside a git work tree or git is unavailable. */
  predicate?: (absPath: string) => boolean;
  warning?: string;
}

/**
 * A predicate over absolute paths under `dir`, true for files git would commit. The
 * listing runs from the real path of `dir`, so every attachment and hook module
 * (which containment keeps under the source root) is covered, and the predicate
 * resolves its argument the same way before looking it up.
 */
export function committableFor(dir: string): Committable {
  let cwd: string;
  try {
    cwd = realpathSync(dir);
  } catch {
    return { warning: `${dir} does not exist; ${NOT_A_WORK_TREE_WARNING}` };
  }
  try {
    execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return { warning: NOT_A_WORK_TREE_WARNING };
  }
  let visible: Set<string>;
  try {
    visible = new Set([...gitVisibleFiles(cwd)].map(p => resolve(cwd, p)));
  } catch {
    return { warning: NOT_A_WORK_TREE_WARNING };
  }
  return {
    predicate: (absPath: string) => {
      let real: string;
      try {
        real = realpathSync(absPath);
      } catch {
        return false;
      }
      return visible.has(real);
    },
  };
}

/**
 * Paths from `git status --porcelain`, relative to `root`, or an error message when
 * git could not be read. A guard that quietly does nothing is worse than no guard, so
 * the failure is returned, never swallowed.
 */
export function uncommittedFiles(root: string): { files: string[]; error?: string } {
  let out = "";
  try {
    // maxBuffer raised well above the 1 MB default: a working tree with many
    // pending changes can emit megabytes of porcelain, and the default would
    // throw ENOBUFS — which must NOT be silently swallowed.
    // --untracked-files=all lists each file of a new folder; the default lists only the folder.
    out = execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], {
      cwd: root,
      encoding: "utf-8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (err) {
    return { files: [], error: err instanceof Error ? err.message : String(err) };
  }
  const files: string[] = [];
  for (const line of out.split("\n")) {
    if (!line.trim()) continue;
    // Format: XY <path>  |  XY <old> -> <new> (rename/copy)
    const rest = line.slice(3);
    const arrow = rest.indexOf(" -> ");
    files.push(arrow === -1 ? rest.trim() : rest.slice(arrow + 4).trim());
  }
  return { files };
}

/**
 * True when git tracks `relPath` under `root` — staged or committed. False for an
 * untracked file, outside a work tree, or when git is unavailable. The `check`
 * command uses it to decide whether graph.json is part of what a commit ships.
 */
export function gitTracksFile(root: string, relPath: string): boolean {
  try {
    execFileSync("git", ["ls-files", "--error-unmatch", "--", relPath], {
      cwd: root,
      stdio: ["ignore", "ignore", "ignore"],
    });
    return true;
  } catch {
    return false;
  }
}

export interface FileHistory {
  created: string;
  modified: string;
  commits: number;
}

/**
 * Author dates per path relative to `root`, from one `git log` over `paths` rather than
 * one process per file. Walking newest first, a rename maps the old path
 * onto the current one, so a document moved between folders keeps its creation date.
 * A commit in `ignore` (full hashes) still carries renames but adds no date. Empty
 * outside a work tree.
 */
export function gitHistory(root: string, paths: string[], ignore = new Set<string>()): Map<string, FileHistory> {
  const history = new Map<string, FileHistory>();
  let out: string;
  try {
    out = execFileSync(
      "git",
      ["-c", "core.quotePath=false", "log", "-M", "--name-status", "--relative", "--format=%x00%H %aI", "--", ...paths],
      { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] },
    );
  } catch {
    return history;
  }
  const renamedTo = new Map<string, string>();
  for (const commit of out.split("\0").slice(1)) {
    const [head, ...lines] = commit.split("\n");
    const [hash, date] = head.split(" ");
    for (const line of lines) {
      const [status, from, to] = line.split("\t");
      if (!from) continue;
      const path = renamedTo.get(to ?? from) ?? to ?? from;
      if (status.startsWith("R") && to) renamedTo.set(from, path);
      if (ignore.has(hash)) continue;
      const h = history.get(path);
      if (h) {
        h.created = date;
        h.commits++;
      } else {
        history.set(path, { created: date, modified: date, commits: 1 });
      }
    }
  }
  return history;
}

/**
 * The commits listed in `.git-blame-ignore-revs` at the top of the work tree: the
 * convention git uses for mechanical commits, such as a migration or a reformat. Lines
 * starting with `#` are comments. Empty when the file or the work tree is missing.
 */
export function ignoredRevisions(root: string): Set<string> {
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const text = readFileSync(join(top, ".git-blame-ignore-revs"), "utf8");
    return new Set(
      text
        .split("\n")
        .map(l => l.trim())
        .filter(l => l && !l.startsWith("#")),
    );
  } catch {
    return new Set();
  }
}

/**
 * When each file under `paths` last changed in git, as an ISO date-time, by path relative
 * to `root`. Commits in `.git-blame-ignore-revs` don't count, so a
 * migration commit doesn't make every document look changed. The history is read with
 * one `git log` and kept for 30 seconds, as long as the document store keeps its cache.
 * Outside a work tree every answer is undefined.
 */
export function gitLastChanged(root: string, paths: () => string[]): (relPath: string) => string | undefined {
  let readAt = -Infinity;
  let history = new Map<string, FileHistory>();
  return relPath => {
    if (Date.now() - readAt > 30_000) {
      history = gitHistory(root, paths(), ignoredRevisions(root));
      readAt = Date.now();
    }
    return history.get(relPath)?.modified;
  };
}

/**
 * Whether a file has changes git hasn't committed: modified, staged, or untracked, the
 * last also through an untracked folder that holds it. Read with one `git status` and
 * kept for 30 seconds, like `gitLastChanged`. Outside a work tree every answer is false.
 */
export function gitUncommitted(root: string): (relPath: string) => boolean {
  let readAt = -Infinity;
  let entries: string[] = [];
  return relPath => {
    if (Date.now() - readAt > 30_000) {
      entries = uncommittedFiles(root).files;
      readAt = Date.now();
    }
    return entries.some(e => e === relPath || (e.endsWith("/") && relPath.startsWith(e)));
  };
}
