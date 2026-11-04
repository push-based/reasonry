/**
 * Keeps refactor-state.md complete: every numbered decision in decoupling-decisions.md has a
 * row in the state document's decision table, and the table names no decision the journal
 * lacks. Delete this file together with refactor-state.md when the refactor ends.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(ROOT, file), "utf-8");

const numbers = (text: string, pattern: RegExp) =>
  [...text.matchAll(pattern)].map(m => Number(m[1])).sort((a, b) => a - b);

describe("refactor-state.md", () => {
  it("has exactly one table row per decision in the journal", () => {
    const journal = numbers(read("decoupling-decisions.md"), /^- \*\*(\d+)[ .(]/gm);
    const state = numbers(read("refactor-state.md"), /^\| (\d+) \|/gm);
    expect(journal.length).toBeGreaterThan(0);
    expect(state).toEqual(journal);
  });
});
