/**
 * Document ID grammar: the shared mint/validate derivation and the pattern builders an
 * engine memoizes from its initiatives' prefixes and its type blocks' ID rules. Pure
 * functions of their inputs.
 *
 * A numbered ID is START-PREFIX-NNNN: START from the type block, PREFIX from the
 * initiative's manifest (DEC-VT-0001). A named ID is START-NAME (PLAN-ROADMAP), and a
 * fixed one is START alone (CHARTER); both repeat across initiatives.
 */

export interface IdRule {
  start: string;
  form: "numbered" | "named" | "fixed";
}

/** The ID prefix a type's numbered IDs carry in an initiative — minted and validated alike. */
export function expectedIdPrefix(start: string, prefix: string): string {
  return `${start}-${prefix}`;
}

export function escapeForRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface IdPatterns {
  /** Global regex over every decision, question, and evidence ID the workspace's prefixes admit. */
  anyRoleId: RegExp;
  /** Anchored test for "this reference names a decision, question, or evidence ID". */
  roleId: RegExp;
  /** Anchored patterns a wiki page's `sources` entry may match. */
  wikiSource: RegExp[];
}

const alternation = (items: string[]) => items.map(escapeForRegex).join("|");

/** Any prefix the workspace's initiatives declare; any well-formed prefix when there are none. */
function prefixPart(prefixes: string[]): string {
  return prefixes.length ? `(?:${alternation(prefixes)})` : "[A-Z][A-Z0-9]*";
}

/** @param roleStarts the ID starts of the decision, question, and evidence types */
export function buildAnyRoleIdPattern(prefixes: string[], roleStarts: string[]): RegExp {
  return new RegExp(`\\b((?:${alternation(roleStarts)})-${prefixPart(prefixes)}-\\d{3,4})\\b`, "g");
}

/** @param rules the ID rules of every type a wiki page may cite (all but reports) */
export function buildWikiSourceIdPatterns(prefixes: string[], slugs: string[], rules: IdRule[]): RegExp[] {
  const out: RegExp[] = [];
  for (const { start, form } of rules) {
    const head = escapeForRegex(start);
    if (form === "numbered") {
      out.push(new RegExp(`^${head}-${prefixPart(prefixes)}-\\d{3,4}$`));
      continue;
    }
    // Named and fixed IDs repeat across initiatives: bare, and namespaced by slug.
    const tail = form === "named" ? "-[A-Z][A-Z0-9_-]*" : "";
    out.push(new RegExp(`^${head}${tail}$`));
    for (const slug of slugs) out.push(new RegExp(`^${escapeForRegex(slug)}/${head}${tail}$`));
  }
  return out;
}

export function deriveIdPatterns(
  prefixes: string[],
  slugs: string[],
  roleStarts: string[],
  citableRules: IdRule[],
): IdPatterns {
  return {
    anyRoleId: buildAnyRoleIdPattern(prefixes, roleStarts),
    roleId: new RegExp(`^(?:${alternation(roleStarts)})-`),
    wikiSource: buildWikiSourceIdPatterns(prefixes, slugs, citableRules),
  };
}
