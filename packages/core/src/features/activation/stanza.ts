/**
 * The short, standing stanza a consumer keeps in its harness's always-loaded instructions
 * file (decisions 57 and 58): KB-01 with the domain of each initiative it consumes, and the
 * pointer to `corpus-navigation`, which holds the rest of the rules. The engine names no
 * harness and no file: the consumer's agent decides where the stanza goes.
 */
import type { Engine } from "../../kernel/engine.js";
import { getInitiativeSlugs } from "../../kernel/fs/walk.js";

export function activationStanza(engine: Engine, initiatives?: string[]): string {
  const known = getInitiativeSlugs(engine);
  const slugs = initiatives?.length ? initiatives : known;
  const unknown = slugs.filter(s => !known.includes(s));
  if (unknown.length) {
    throw new Error(`Unknown initiative(s): ${unknown.join(", ")}. Initiatives: ${known.join(", ") || "(none)"}`);
  }
  const domains = slugs.map(slug => {
    const manifest = engine.manifestConfig(slug);
    if (!manifest) throw new Error(`The manifest of "${slug}" is invalid; run validate.`);
    return `- \`${slug}\`: ${manifest.domain}`;
  });
  return [
    "## Knowledge base",
    "",
    "**KB-01.** Before work in one of these domains, consult the knowledge base first and ground the work in what it says:",
    "",
    ...domains,
    "",
    "Before that work, call the knowledge base's `get_skill` tool with `corpus-navigation`. It says how to search, how far to trust what you find, and when to report a problem.",
    "",
  ].join("\n");
}
