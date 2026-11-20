import { relative, sep } from "node:path";

/**
 * A paragraph for a server's instructions when the workspace isn't the folder the server
 * started in: the agent works in the start folder, and the paths the tools return are
 * relative to the workspace. Empty when the two folders are the same.
 */
export function workspaceNote(startDir: string | undefined, root: string): string {
  const rel = startDir ? relative(startDir, root).split(sep).join("/") : "";
  return rel
    ? `\n\nThe workspace is the '${rel}' folder. Paths in tool results and in the skills are relative to that folder, not to the folder you work in.`
    : "";
}
