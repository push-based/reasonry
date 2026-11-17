/**
 * Relative Markdown links that follow moved files. A step that moves or renames files
 * calls `relink` on every Markdown file, with each link judged from the file's old place.
 */
import { posix } from "node:path";

const LINK = /\[([^[\]\n]*)\]\(([^()\s]+)\)/g;

/**
 * `text` with its relative links re-pointed: a link to a moved file gets the file's new
 * place, and a link inside a moved file is re-based on the file's new folder.
 * @param path the file's place before the moves
 * @param moves old path → new path, workspace-relative
 */
export function relink(text: string, path: string, moves: ReadonlyMap<string, string>): string {
  const newPath = moves.get(path) ?? path;
  return text.replace(LINK, (whole, label: string, target: string) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#") || target.startsWith("/")) return whole;
    const [file, anchor] = target.split("#", 2);
    const resolved = posix.normalize(posix.join(posix.dirname(path), file));
    const dest = moves.get(resolved) ?? resolved;
    if (dest === resolved && newPath === path) return whole;
    const rel = posix.relative(posix.dirname(newPath), dest);
    return `[${label}](${rel}${anchor !== undefined ? `#${anchor}` : ""})`;
  });
}
