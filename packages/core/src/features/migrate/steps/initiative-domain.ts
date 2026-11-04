/**
 * Step `initiative-domain`: every initiative manifest names the work its knowledge base
 * governs, in one phrase (decision 58). `get_activation` hands it to consumers as the
 * domain of the KB-01 rule. Each manifest without `domain` asks, keyed by the initiative
 * slug: the answer is the phrase. The initiative template gains a `{{domain}}` placeholder.
 */
import type { MigrationStep } from "../run.js";

const CONFIG = "docs-mcp.config.json";
const TEMPLATE = "templates/initiative/initiative.json";

/** The manifest with `domain` placed right after `prefix`. */
function withDomain(manifest: Record<string, unknown>, domain: string): string {
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(manifest)) {
    next[k] = v;
    if (k === "prefix") next.domain = domain;
  }
  if (!("domain" in next)) next.domain = domain;
  return `${JSON.stringify(next, null, 2)}\n`;
}

export const initiativeDomain: MigrationStep = {
  id: "initiative-domain",
  title: "Name the work each initiative governs",
  run(files, ctx) {
    const template = files.read(TEMPLATE);
    if (template !== null) {
      const parsed = JSON.parse(template) as Record<string, unknown>;
      if (!("domain" in parsed))
        files.write(TEMPLATE, withDomain(parsed, "{{domain}}"), "added the domain placeholder");
    }
    const config = JSON.parse(files.read(CONFIG) ?? "{}") as { roots?: { source?: string } };
    const sourceRoot = config.roots?.source;
    if (!sourceRoot) return;
    for (const path of files.list(sourceRoot).filter(p => p.endsWith("/initiative.json"))) {
      const slug = path.slice(sourceRoot.length + 1).split("/")[0];
      let manifest: Record<string, unknown>;
      try {
        manifest = JSON.parse(files.read(path) ?? "") as Record<string, unknown>;
      } catch {
        continue; // A manifest that isn't JSON is validate's finding, not this step's.
      }
      if (typeof manifest.domain === "string" && manifest.domain) continue;
      const answer = ctx.answer(slug)?.trim();
      if (answer) files.write(path, withDomain(manifest, answer), "added the domain");
      else {
        ctx.ask(
          slug,
          `Which work needs the "${slug}" knowledge base? Answer with one phrase, such as "planning the tram network".`,
        );
      }
    }
  },
};
