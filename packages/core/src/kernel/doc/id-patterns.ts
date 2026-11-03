/**
 * Document ID grammar: the shared mint/validate derivation and the pattern builders
 * an engine memoizes from its initiatives' prefixes. Pure functions of their inputs.
 */

export function adrPrefixInfix(adrPrefix: string): string {
  return adrPrefix.replace(/^ADR-?/, "");
}

/** The ID prefix a (docType, adr_prefix) pair mints — and is validated against. */
export function expectedIdPrefix(docType: "adr" | "rfc" | "evidence", adrPrefix: string): string {
  if (docType === "adr") return adrPrefix;
  const infix = adrPrefixInfix(adrPrefix);
  const head = docType === "rfc" ? "RFC" : "EVID";
  return infix ? `${head}-${infix}` : head;
}

export function escapeForRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface IdPatterns {
  /** Global regex over every ADR/RFC/EVID id form the workspace's prefixes admit. */
  anyAdr: RegExp;
  /** Anchored patterns a wiki page's `sources` entry may match. */
  wikiSource: RegExp[];
}

export function buildAnyAdrPattern(prefixes: string[]): RegExp {
  // Anchored derivation, with empty infixes (a bare "ADR" prefix) dropped so they
  // cannot inject an empty alternation branch into the patterns below.
  const infixes = prefixes.map(adrPrefixInfix).filter(Boolean);
  const adrPart = infixes.length ? `ADR-(?:${infixes.join("|")})-\\d{3,4}` : "ADR-[A-Z][A-Z0-9]+-\\d{3,4}";
  // The optional infix group wraps the alternation so the trailing "-" applies to
  // every infix, not just the last one (`(?:(?:PROJ|OPS)-)?`, not `(?:PROJ|OPS-)?`).
  const rfcPart = infixes.length ? `RFC-(?:(?:${infixes.join("|")})-)?\\d{4}` : "RFC-\\d{4}";
  const evidPart = infixes.length ? `EVID-(?:(?:${infixes.join("|")})-)?\\d{4}` : "EVID-\\d{4}";
  return new RegExp(`\\b(${adrPart}|${rfcPart}|${evidPart})\\b`, "g");
}

export function buildWikiSourceIdPatterns(prefixes: string[], slugs: string[]): RegExp[] {
  const infixes = prefixes.map(adrPrefixInfix).filter(Boolean); // e.g. ["PROJ", "OPS"]

  // ADR patterns — initiative-prefixed (ADR-PROJ-0001, ADR-OPS-0026)
  const adrPatterns = prefixes.length
    ? prefixes.map(p => new RegExp(`^${p}-\\d{3,4}$`))
    : [/^ADR-[A-Z][A-Z0-9]+-\d{3,4}$/];

  // RFC patterns — plain (RFC-0004) and initiative-prefixed (RFC-PROJ-0013, RFC-OPS-0005)
  const rfcPatterns: RegExp[] = [/^RFC-\d{4}$/];
  for (const infix of infixes) {
    rfcPatterns.push(new RegExp(`^RFC-${infix}-\\d{4}$`));
  }

  // EVID patterns — plain (EVID-0004) and initiative-prefixed (EVID-PROJ-0006, EVID-OPS-0003)
  const evidPatterns: RegExp[] = [/^EVID-\d{4}$/];
  for (const infix of infixes) {
    evidPatterns.push(new RegExp(`^EVID-${infix}-\\d{4}$`));
  }

  // Charter/context/plan — bare (CHARTER) and namespaced (my-initiative/CHARTER)
  const contextPatterns: RegExp[] = [/^CHARTER$/, /^CONTEXT-[A-Z][A-Z0-9_-]*$/, /^PLAN-[A-Z][A-Z0-9_-]*$/];
  for (const slug of slugs) {
    const escaped = escapeForRegex(slug);
    contextPatterns.push(new RegExp(`^${escaped}/CHARTER$`));
    contextPatterns.push(new RegExp(`^${escaped}/CONTEXT-[A-Z][A-Z0-9_-]*$`));
    contextPatterns.push(new RegExp(`^${escaped}/PLAN-[A-Z][A-Z0-9_-]*$`));
  }

  return [...adrPatterns, ...rfcPatterns, ...evidPatterns, ...contextPatterns];
}

export function deriveIdPatterns(prefixes: string[], slugs: string[]): IdPatterns {
  return { anyAdr: buildAnyAdrPattern(prefixes), wikiSource: buildWikiSourceIdPatterns(prefixes, slugs) };
}
