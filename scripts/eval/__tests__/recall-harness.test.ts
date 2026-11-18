import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { computeRecall, formatReport, loadGoldSet, type SearchFn } from "../recall-harness.js";
import { search, type SearchResult } from "@push-based/wikiphant-core/features/search/search.js";
import type { ResolvedConfig } from "@push-based/wikiphant-core/kernel/config/resolve.js";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";

describe("computeRecall — metrics", () => {
  it("scores a perfect retrieval as recall 1 and rr 1", async () => {
    const stub: SearchFn = async () => [{ id: "A" }, { id: "B" }, { id: "C" }];
    const r = await computeRecall([{ query: "q", expected: ["A"] }], stub, 10);
    expect(r.recallAtK).toBe(1);
    expect(r.mrr).toBe(1);
    expect(r.perQuery[0].hits).toEqual(["A"]);
  });

  it("computes partial recall and rank-based reciprocal rank", async () => {
    // Expected A (rank 3) and D (absent): recall = 1/2, rr = 1/3.
    const stub: SearchFn = async () => [{ id: "X" }, { id: "Y" }, { id: "A" }];
    const r = await computeRecall([{ query: "q", expected: ["A", "D"] }], stub, 10);
    expect(r.perQuery[0].recall).toBeCloseTo(0.5, 6);
    expect(r.perQuery[0].reciprocalRank).toBeCloseTo(1 / 3, 6);
  });

  it("respects the k cutoff — a hit beyond k does not count", async () => {
    const stub: SearchFn = async () => [{ id: "X" }, { id: "Y" }, { id: "A" }];
    const r = await computeRecall([{ query: "q", expected: ["A"], k: 2 }], stub, 10);
    expect(r.perQuery[0].recall).toBe(0);
    expect(r.perQuery[0].reciprocalRank).toBe(0);
  });

  it("passes native filters and limit through to the backend", async () => {
    const seen: Array<{ initiative?: string; provenance?: string; limit: number }> = [];
    const stub: SearchFn = async (_q, opts) => {
      seen.push(opts);
      return [];
    };
    await computeRecall(
      [{ query: "q", expected: ["A"], provenance: "provenance/first-party", initiative: "x" }],
      stub,
      5,
    );
    expect(seen[0]).toMatchObject({ provenance: "provenance/first-party", initiative: "x", limit: 5 });
  });

  it("averages recall and MRR across cases", async () => {
    const stub: SearchFn = async q => (q === "hit" ? [{ id: "A" }] : [{ id: "Z" }]);
    const r = await computeRecall(
      [
        { query: "hit", expected: ["A"] },
        { query: "miss", expected: ["A"] },
      ],
      stub,
      10,
    );
    expect(r.recallAtK).toBe(0.5);
    expect(r.mrr).toBe(0.5);
    expect(r.caseCount).toBe(2);
    expect(formatReport(r)).toContain("recall@10: 50.0%");
  });
});

describe("loadGoldSet", () => {
  let ws: TempWorkspace;
  beforeEach(() => {
    ws = new TempWorkspace();
  });
  afterEach(() => ws.cleanup());

  it("parses a valid gold set", () => {
    const p = join(ws.root, "gold.json");
    writeFileSync(p, JSON.stringify([{ query: "q", expected: ["A"] }]));
    const gs = loadGoldSet(p);
    expect(gs).toHaveLength(1);
    expect(gs[0].query).toBe("q");
  });

  it("rejects a malformed gold set (missing `expected`)", () => {
    const p = join(ws.root, "bad.json");
    writeFileSync(p, JSON.stringify([{ query: "q" }]));
    expect(() => loadGoldSet(p)).toThrow();
  });
});

describe("recall harness — measures the aliases effect end-to-end", () => {
  let ws: TempWorkspace;
  afterEach(() => ws?.cleanup());

  function cfg(): ResolvedConfig["search"] {
    return ws.engine.config.search;
  }
  const backend =
    (c: ResolvedConfig["search"]): SearchFn =>
    (query, opts): Promise<SearchResult[]> =>
      search(ws.engine, query, c, opts);

  function writeAuthDoc(w: TempWorkspace, aliases?: string[]): void {
    w.writeSource(
      "my-initiative/decisions/accepted/DEC-PROJ-0001-auth.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Authentication architecture",
        summary: "How the platform authenticates users",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/x"],
        date: "2026-01-01",
        ...(aliases ? { aliases } : {}),
      },
      "# Authentication architecture\n\nTokens are issued per session.",
    );
    w.reset();
  }

  it("recall is 0 without an alias and 1 with it, for a cross-vocabulary query", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x"], recommends: [] });

    const gold = [{ query: "singlesignon", expected: ["DEC-PROJ-0001"] }];

    // Control: "singlesignon" appears nowhere in the doc.
    writeAuthDoc(ws);
    const before = await computeRecall(gold, backend(cfg()), 10);
    expect(before.recallAtK).toBe(0);

    // Add the alias → the doc becomes findable by the cross-vocabulary term.
    writeAuthDoc(ws, ["singlesignon"]);
    const after = await computeRecall(gold, backend(cfg()), 10);
    expect(after.recallAtK).toBe(1);
    expect(after.perQuery[0].reciprocalRank).toBe(1);
  });
});
