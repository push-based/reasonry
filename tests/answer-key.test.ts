/**
 * The answer key for the eval corpus names documents and quotes their planted defects. A
 * migration or an edit that renames a document or rewrites a defect's wording would leave the
 * key pointing at nothing, and an eval would then score agents against defects that no longer
 * exist. This test reads each row of the key's "Planted defects" and "Held tensions" tables and
 * checks that every document the row names exists and every quoted phrase stands verbatim in
 * one of those documents.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const KEY = join(ROOT, "evals/fixtures/test-initiative-answer-key.md");
const INITIATIVE = join(ROOT, "evals/workspace/source/initiatives/test-initiative");

const docs = readdirSync(INITIATIVE, { recursive: true, encoding: "utf-8" }).filter(f => f.endsWith(".md"));

/** The documents a "Where" cell names: IDs such as ADR-VT-0001 and paths such as `plan/roadmap.md`. */
function named(where: string): string[] {
  const ids = where.match(/\b(?:ADR|RFC|EVID)-VT-\d{4}\b/g) ?? [];
  const paths = [...where.matchAll(/`([^`]+\.md)`/g)].map(m => m[1]);
  return [
    ...ids.map(id => docs.find(f => f.split("/").pop()!.startsWith(`${id}-`)) ?? `missing: ${id}`),
    ...paths.map(p => (docs.includes(p) ? p : `missing: ${p}`)),
  ];
}

/** Table rows of one section, split into cells. */
function rows(section: string): string[][] {
  const text = readFileSync(KEY, "utf-8");
  const start = text.indexOf(`## ${section}\n`);
  if (start < 0) throw new Error(`no section ${section}`);
  const end = text.indexOf("\n## ", start + 1);
  return text
    .slice(start, end < 0 ? undefined : end)
    .split("\n")
    .filter(l => /^\| [A-Z]+\d+ \|/.test(l))
    .map(l => l.split(" | ").map(c => c.replace(/^\| |\s\|$/g, "")));
}

const cases = [
  ...rows("Planted defects").map(([id, , where, finds]) => ({ id, where, finds })),
  ...rows("Held tensions").map(([id, where, finds]) => ({ id, where, finds })),
];

describe("the test initiative answer key", () => {
  it("has rows in both tables", () => {
    expect(cases.length).toBeGreaterThan(20);
  });

  it.each(cases)("$id names documents that exist and quotes them verbatim", ({ where, finds }) => {
    const files = named(where);
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter(f => f.startsWith("missing: "))).toEqual([]);
    const texts = files.map(f => readFileSync(join(INITIATIVE, f), "utf-8"));
    const quotes = [...finds.matchAll(/"([^"]+)"/g)].map(m => m[1]);
    expect(quotes.filter(q => !texts.some(t => t.includes(q)))).toEqual([]);
  });
});
