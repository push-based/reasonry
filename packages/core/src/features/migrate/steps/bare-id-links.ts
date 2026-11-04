/**
 * Step `bare-id-links`: a Markdown link in a document body whose text is a bare document ID
 * and whose target is that document's file becomes the bare ID (decision 28, the rule of
 * the former `scripts/depath-body-links.mjs`). The engine resolves a bare ID without a
 * path, and a path breaks when the file moves.
 *
 * `[ADR-PROJ-0034](../decisions/ADR-PROJ-0034-example.md)` → `ADR-PROJ-0034`
 *
 * A link stays when it carries an anchor, points outside the source root or at a file whose
 * name doesn't start with the ID, or sits in code. The frontmatter is never touched.
 */
import { posix } from "node:path";
import type { MigrationStep } from "../run.js";

const CONFIG = "docs-mcp.config.json";
const LINK = /\[([^[\]\n]*)\]\(([^()\n]*)\)/g;
const BARE_ID = /^[A-Z][A-Z0-9]*-(?:[A-Z][A-Z0-9]*-)?\d{3,5}$/;

/** The body with fenced blocks and inline code blanked out, same length, so offsets match. */
function maskCode(body: string): string {
  let fence: RegExp | null = null;
  return body
    .split("\n")
    .map(line => {
      const open = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
      if (!fence && open) {
        fence = new RegExp(`^\\s{0,3}\\${open[1][0]}{${open[1].length},}\\s*$`);
        return " ".repeat(line.length);
      }
      if (fence) {
        if (fence.test(line)) fence = null;
        return " ".repeat(line.length);
      }
      return line.replace(/(`+)[^`\n]*?\1/g, m => " ".repeat(m.length));
    })
    .join("\n");
}

export const bareIdLinks: MigrationStep = {
  id: "bare-id-links",
  title: "Write links to documents as bare IDs",
  run(files) {
    const config = JSON.parse(files.read(CONFIG) ?? "{}") as { roots?: { source?: string } };
    const sourceRoot = config.roots?.source;
    if (!sourceRoot) return;
    for (const path of files.list(sourceRoot)) {
      if (!path.endsWith(".md")) continue;
      const text = files.read(path) ?? "";
      const end = text.startsWith("---") ? text.indexOf("\n---", 3) : -1;
      const start = end === -1 ? 0 : text.indexOf("\n", end + 4) + 1 || text.length;
      const body = text.slice(start);
      let out = "";
      let cursor = 0;
      let count = 0;
      for (const m of maskCode(body).matchAll(LINK)) {
        const [whole, label, target] = m;
        const file = target.trim().split(/\s+/)[0] ?? "";
        if (!BARE_ID.test(label) || file.includes("#") || /^[a-z][a-z0-9+.-]*:/i.test(file)) continue;
        if (!file.endsWith(".md") || !posix.basename(file).startsWith(label)) continue;
        const resolved = posix.normalize(posix.join(posix.dirname(path), file));
        if (!resolved.startsWith(`${sourceRoot}/`)) continue;
        out += body.slice(cursor, m.index) + label;
        cursor = m.index + whole.length;
        count += 1;
      }
      if (count)
        files.write(path, text.slice(0, start) + out + body.slice(cursor), `wrote ${count} link(s) as bare IDs`);
    }
  },
};
