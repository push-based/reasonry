import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { Charset } from "flexsearch";
import { search, invalidateIndex, type SearchResult } from "../search.js";
import { encodeTerms, buildTermStats, documentReach, normalize } from "../rank.js";
import { buildIndex, makeEncoder, resolveCharset } from "../builder.js";
import { resolveCurrentId } from "../currency.js";
import type { FieldResultList } from "../types.js";
import { getAllDocuments, type DocumentEntry } from "../../documents/store.js";
import type { ResolvedConfig } from "../../../kernel/config/resolve.js";
import { TempWorkspace, presetConfig } from "@docs-mcp/test-utils";

// ─────────────────────────────────────────────────────────────────────────────
// CHARACTERIZATION — features/search
//
// Pins the search stack's behaviour AS IT IS TODAY, at the level of exact scores,
// exact orderings and exact token strings. The planned FlexSearch → MiniSearch/BM25
// swap would keep every existing "does it find the doc" test green while silently
// changing what the engine returns; these assertions are the ones that go red.
//
// What is pinned here and NOT in search.test.ts (read first, deliberately not
// duplicated): the numeric field weighting derived from `resolution`, the encoder's
// phonetic folding (LatinBalance) as observable token strings, the forward-PREFIX
// reach used for IDF, the `normalize` identity shortcuts, resolveCurrentId's
// non-cycle edge cases, the blend at all three of wholeQueryWeight 0/0.5/1, the
// `suggest` flag's effect on ranking, the limit/minScore boundaries, and what the
// `match` map actually contains.
//
// ─────────────────────────────────────────────────────────────────────────────

let ws: TempWorkspace;

beforeEach(() => {
  ws = new TempWorkspace();
  ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/search"], recommends: [] });
});

afterEach(() => ws?.cleanup());

function cfg(): ResolvedConfig["search"] {
  return ws.engine.config.search;
}

const ids = (results: SearchResult[]): string[] => results.map(r => r.id);

const rankOf = (results: SearchResult[], id: string): number => {
  const i = results.findIndex(r => r.id === id);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
};

/** A DocumentEntry with every field defaulted — for the pure helpers, which take
 *  entries directly and never touch the filesystem. */
function entry(fields: Partial<DocumentEntry>): DocumentEntry {
  return {
    id: "",
    path: "/tmp/x.md",
    relativePath: "x.md",
    doc_type: "adr",
    title: "",
    summary: "",
    status: "accepted",
    succeeded_by: [],
    initiative: "my-initiative",
    tags: [],
    aliases: [],
    provenance: [],
    date: "",
    body: "",
    raw: "",
    ...fields,
  };
}

/**
 * Two documents carrying "wolverine" in exactly one field each: the first in `title`
 * (resolution 9), the second in `body` (resolution 3). Every score assertion that
 * depends on field weighting uses this corpus.
 */
function seedFieldWeights(w: TempWorkspace): { titleDoc: string; bodyDoc: string } {
  const titleDoc = w.writeSource(
    "my-initiative/decisions/accepted/ADR-PROJ-0001-title-hit.md",
    {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "Wolverine review",
      summary: "A capacity plan for the team",
      status: "accepted",
      initiative: "my-initiative",
      tags: ["topic/search"],
      date: "2026-01-01",
    },
    "# Capacity\n\nNothing else here.",
  );
  const bodyDoc = w.writeSource(
    "my-initiative/decisions/accepted/ADR-PROJ-0002-body-hit.md",
    {
      doc_type: "adr",
      id: "ADR-PROJ-0002",
      title: "Storage layout",
      summary: "How storage is laid out",
      status: "accepted",
      initiative: "my-initiative",
      tags: ["topic/search"],
      date: "2026-01-02",
    },
    "# Storage layout\n\nThe wolverine subsystem writes here.",
  );
  w.reset();
  return { titleDoc, bodyDoc };
}

/** Six documents sharing a corpus-wide term plus one carrying a term nobody else has. */
function seedRarity(w: TempWorkspace): void {
  for (let i = 1; i <= 6; i++) {
    w.writeSource(
      `my-initiative/decisions/accepted/ADR-PROJ-010${i}-common.md`,
      {
        doc_type: "adr",
        id: `ADR-PROJ-010${i}`,
        title: `Platform note ${i}`,
        summary: "Platform notes about the platform",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-01-01",
      },
      "# Platform note\n\nThe platform is discussed here.",
    );
  }
  w.writeSource(
    "my-initiative/decisions/accepted/ADR-PROJ-0200-rare.md",
    {
      doc_type: "adr",
      id: "ADR-PROJ-0200",
      title: "Narwhal capacity review",
      summary: "Capacity planning for narwhal workloads",
      status: "accepted",
      initiative: "my-initiative",
      tags: ["topic/search"],
      date: "2026-01-02",
    },
    "# Narwhal capacity review\n\nNarwhal throughput.",
  );
  w.reset();
}

/** Three documents spread over two initiatives, two doc types and two statuses. */
function seedFilters(w: TempWorkspace): void {
  w.addInitiative("other-initiative", { adr_prefix: "ADR-OPS", tags: ["topic/ops"], recommends: [] });
  w.writeSource(
    "my-initiative/decisions/accepted/ADR-PROJ-0001-a.md",
    {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "Wolverine review",
      summary: "Wolverine capacity",
      status: "accepted",
      initiative: "my-initiative",
      tags: ["topic/search"],
      date: "2026-01-01",
    },
    "# Wolverine review\n\nBody text.",
  );
  w.writeSource(
    "my-initiative/proposals/RFC-PROJ-0001-b.md",
    {
      doc_type: "rfc",
      id: "RFC-PROJ-0001",
      title: "Wolverine proposal",
      summary: "Wolverine proposal",
      status: "proposed",
      initiative: "my-initiative",
      tags: ["topic/search"],
      date: "2026-01-02",
    },
    "# Wolverine proposal\n\nBody text.",
  );
  w.writeSource(
    "other-initiative/decisions/accepted/ADR-OPS-0001-c.md",
    {
      doc_type: "adr",
      id: "ADR-OPS-0001",
      title: "Wolverine runbook",
      summary: "Wolverine runbook",
      status: "accepted",
      initiative: "other-initiative",
      tags: ["topic/ops"],
      date: "2026-01-03",
    },
    "# Wolverine runbook\n\nBody text.",
  );
  w.reset();
}

// ── rank.encodeTerms ─────────────────────────────────────────────────────────
//
// The exact token strings are the contract between the query path and the index:
// both sides encode through the same LatinBalance charset, so a swap that changes
// the folding changes which documents are reachable at all.

describe("encodeTerms — tokenization and the LatinBalance folding", () => {
  it("folds each word phonetically and drops the bare-number segments of an id", () => {
    const enc = makeEncoder(cfg());
    expect(encodeTerms(enc, "Platform search architecture")).toEqual(["platform", "searkh", "arkhetektore"]);
    // "0001" is a bare number → dropped before it ever reaches the encoder.
    expect(encodeTerms(enc, "ADR-PROJ-0001")).toEqual(["atr", "prok"]);
  });

  it("drops single-character tokens and bare numbers, keeping short mixed tokens", () => {
    const enc = makeEncoder(cfg());
    // "a" and "b" encode to one character each; "cd" folds to "kt".
    expect(encodeTerms(enc, "a b cd")).toEqual(["kt"]);
    // "42" and "7" are bare numbers; "x9" is not, and survives as "s9".
    expect(encodeTerms(enc, "42 7 x9")).toEqual(["s9"]);
  });

  it("splits on any non-letter/non-number and normalizes diacritics", () => {
    const enc = makeEncoder(cfg());
    expect(encodeTerms(enc, "café naïve")).toEqual(["kafe", "maefe"]);
    expect(encodeTerms(enc, "single-sign-on")).toEqual(["semkle", "sekm", "om"]);
  });

  it("returns an empty list for empty, whitespace-only and non-string input", () => {
    const enc = makeEncoder(cfg());
    expect(encodeTerms(enc, "")).toEqual([]);
    expect(encodeTerms(enc, "   ")).toEqual([]);
    // `String(text ?? "")` is what keeps a null/undefined/number field from throwing.
    expect(encodeTerms(enc, null as unknown as string)).toEqual([]);
    expect(encodeTerms(enc, undefined as unknown as string)).toEqual([]);
    expect(encodeTerms(enc, 123 as unknown as string)).toEqual([]);
  });
});

// ── rank.buildTermStats / documentReach ──────────────────────────────────────

describe("buildTermStats — what the IDF pass counts", () => {
  const docs = [
    entry({ id: "ADR-PROJ-0001", title: "Structured logging", tags: ["topic/omitted"] }),
    entry({ id: "ADR-PROJ-0002", body: "structure", aliases: ["zephyrpost"] }),
    // No id and no text: contributes no token, but still counts towards docCount.
    entry({ id: "", title: "" }),
  ];

  it("indexes the configured fields plus aliases, and never the tags", () => {
    const stats = buildTermStats(docs, cfg());

    expect(stats.tokens).toEqual(["atr", "lokemk", "prok", "sepherpost", "stroktore", "stroktoret"]);
    // `id` is a configured index field, so both id tokens are shared by the two docs
    // that have one; "topic/omitted" would fold to "topek"/"omettet" and is absent.
    expect([...stats.postings.get("atr")!]).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0002"]);
    expect([...stats.postings.get("lokemk")!]).toEqual(["ADR-PROJ-0001"]);
    expect([...stats.postings.get("sepherpost")!]).toEqual(["ADR-PROJ-0002"]);
    expect(stats.tokens).not.toContain("topek");
  });

  it("counts every document in docCount, including one carrying no token at all", () => {
    expect(buildTermStats(docs, cfg()).docCount).toBe(3);
  });

  it("counts FORWARD-PREFIX reach, not exact matches", () => {
    const stats = buildTermStats(docs, cfg());
    // "structure" folds to "stroktore"; "structured" folds to "stroktoret". The prefix
    // relation is what makes the second document reachable from the first's query term.
    expect(documentReach(stats, "stroktore")).toBe(2);
    expect(documentReach(stats, "stroktoret")).toBe(1);
  });

  it("returns 0 for a term no document carries, and the whole token-carrying corpus for an empty term", () => {
    const stats = buildTermStats(docs, cfg());
    expect(documentReach(stats, "qqqzz")).toBe(0);
    // Every token starts with "": reach is the count of docs holding at least one token,
    // which is 2 of the 3 here. search(ws.engine) never passes "" (encodeTerms drops it first).
    expect(documentReach(stats, "")).toBe(2);
  });
});

describe("normalize — the score rescaling before the blend", () => {
  it("divides by the maximum into 0..1 and leaves the input map untouched", () => {
    const input = new Map([
      ["a", 2],
      ["b", 4],
    ]);
    const out = normalize(input);
    expect([...out]).toEqual([
      ["a", 0.5],
      ["b", 1],
    ]);
    expect(out).not.toBe(input);
    expect([...input]).toEqual([
      ["a", 2],
      ["b", 4],
    ]);
  });

  it("returns the SAME map instance, unscaled, when the maximum is not positive", () => {
    // The `max <= 0` shortcut returns the argument by reference rather than a copy —
    // callers must not assume they own the returned map.
    const zeros = new Map([
      ["a", 0],
      ["b", 0],
    ]);
    expect(normalize(zeros)).toBe(zeros);

    const negatives = new Map([["a", -3]]);
    expect(normalize(negatives)).toBe(negatives);
    expect(negatives.get("a")).toBe(-3);

    const empty = new Map<string, number>();
    expect(normalize(empty)).toBe(empty);
  });
});

// ── builder.resolveCharset / makeEncoder / buildIndex ────────────────────────

describe("resolveCharset / makeEncoder", () => {
  it("maps every configured preset name to its Charset and falls back to LatinBalance", () => {
    const names = [
      "Exact",
      "Default",
      "Normalize",
      "LatinBalance",
      "LatinAdvanced",
      "LatinExtra",
      "LatinSoundex",
    ] as const;
    for (const name of names) {
      expect(resolveCharset({ ...cfg(), encoder: name })).toBe(Charset[name]);
    }
    // An encoder name outside the map (a hand-edited config, or a preset removed by a
    // FlexSearch upgrade) degrades to LatinBalance rather than throwing.
    expect(resolveCharset({ ...cfg(), encoder: "Bogus" as never })).toBe(Charset.LatinBalance);
  });

  it("builds an encoder that actually folds according to the resolved charset", () => {
    expect(makeEncoder({ ...cfg(), encoder: "Exact" }).encode("Structured Logging")).toEqual(["Structured", "Logging"]);
    expect(makeEncoder({ ...cfg(), encoder: "LatinBalance" }).encode("Structured Logging")).toEqual([
      "stroktoret",
      "lokemk",
    ]);
    expect(makeEncoder({ ...cfg(), encoder: "LatinSoundex" }).encode("Structured Logging")).toEqual(["s362", "l252"]);
    // The unknown-name fallback is observable in the tokens, not just the identity.
    expect(makeEncoder({ ...cfg(), encoder: "Bogus" as never }).encode("Structured Logging")).toEqual([
      "stroktoret",
      "lokemk",
    ]);
  });
});

describe("buildIndex — alias folding", () => {
  it("folds aliases into the body FIELD without mutating the source entry", async () => {
    const doc = entry({
      id: "ADR-PROJ-0001",
      title: "Mail relay design",
      body: "Relay body.",
      aliases: ["zephyrpost"],
    });
    const index = buildIndex([doc], cfg());

    // The entry handed to buildIndex is the same object the read tools return, so a
    // mutation here would leak alias tokens into every document read.
    expect(doc.body).toBe("Relay body.");

    const hit = (await index.searchAsync("zephyrpost", { limit: 10 })) as unknown as FieldResultList;
    expect(hit).toEqual([{ field: "body", result: ["ADR-PROJ-0001"] }]);
  });
});

// ── search — field weighting ─────────────────────────────────────────────────

describe("search — the score is derived from the field `resolution`", () => {
  it("scores a title-only hit at 1 and a body-only hit at exactly 1/3", async () => {
    seedFieldWeights(ws);
    const results = await search(ws.engine, "wolverine", cfg(), { limit: 10 });

    // fieldWeight = resolution / maxResolution: title 9/9 = 1, body 3/9 = 1/3. Both
    // documents sit at position 0 of their own field list, so no positional decay
    // applies, and the blend rescales back onto the whole-query pass's magnitude.
    expect(ids(results)).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0002"]);
    expect(results[0].score).toBe(1);
    expect(results[1].score).toBeCloseTo(1 / 3, 12);
    expect(results[0].match).toEqual({ title: ["wolverine"] });
    expect(results[1].match).toEqual({ body: ["wolverine"] });
  });
});

describe("search — alias hits enter at body weight and stay out of the snippet", () => {
  it("scores an alias-only hit like a body hit and returns a clean summary and stored body", async () => {
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0003-relay.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0003",
        title: "Mail relay design",
        summary: "Relay capacity planning",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-01-03",
        aliases: ["zephyrpost"],
      },
      "# Mail relay design\n\nRelay body.",
    );
    ws.reset();

    const results = await search(ws.engine, "zephyrpost", cfg(), { limit: 10 });
    expect(ids(results)).toEqual(["ADR-PROJ-0003"]);
    // Same 3/9 body weight a real body occurrence earns — the alias is folded into the
    // body field, so it can never outrank a genuine title match.
    expect(results[0].score).toBeCloseTo(1 / 3, 12);
    expect(results[0].match).toEqual({ body: ["zephyrpost"] });
    expect(results[0].summary).toBe("Relay capacity planning");

    // The store's copy of the body is the un-folded one.
    const stored = (await getAllDocuments(ws.engine)).find(d => d.id === "ADR-PROJ-0003")!;
    expect(stored.body).not.toContain("zephyrpost");
    expect(stored.aliases).toEqual(["zephyrpost"]);
  });
});

// ── search — the whole-query / IDF blend ─────────────────────────────────────

describe("search — wholeQueryWeight at 0, 0.5 and 1", () => {
  it("moves the rare-term document from first to last as the whole-query share goes 0 → 1", async () => {
    seedRarity(ws);
    const query = "platform narwhal";

    invalidateIndex(ws.engine);
    const pureIdf = await search(ws.engine, query, { ...cfg(), wholeQueryWeight: 0 }, { limit: 10 });
    invalidateIndex(ws.engine);
    const blended = await search(ws.engine, query, { ...cfg(), wholeQueryWeight: 0.5 }, { limit: 10 });
    invalidateIndex(ws.engine);
    const wholeOnly = await search(ws.engine, query, { ...cfg(), wholeQueryWeight: 1 }, { limit: 10 });

    // alpha = 0: rank is driven entirely by term rarity, so the one document carrying
    // the rare term wins outright.
    expect(rankOf(pureIdf, "ADR-PROJ-0200")).toBe(0);
    // alpha = 0.5 (the shipped default): the blend lifts it to second — a document
    // matching only the rare term earns at most (1 - alpha) from the whole-query pass.
    expect(rankOf(blended, "ADR-PROJ-0200")).toBe(1);
    // alpha = 1: IDF off, and the rare document sinks below all six common ones.
    expect(rankOf(wholeOnly, "ADR-PROJ-0200")).toBe(6);

    // The blend also changes how many documents clear minScore: at alpha = 0 the
    // common documents are squeezed down and the sixth of them falls under 0.15.
    expect(pureIdf).toHaveLength(6);
    expect(blended).toHaveLength(7);
    expect(wholeOnly).toHaveLength(7);
  });
});

describe("search — the `suggest` flag", () => {
  it("changes the ranking, because a non-suggesting multi-term query must match one field wholly", async () => {
    seedRarity(ws);
    const query = "platform narwhal";

    invalidateIndex(ws.engine);
    const suggesting = await search(ws.engine, query, cfg(), { limit: 10, suggest: true });
    invalidateIndex(ws.engine);
    const strict = await search(ws.engine, query, cfg(), { limit: 10, suggest: false });

    // With suggest on, the whole-query pass returns partial matches and the corpus-wide
    // term carries the top spot. With it off no document holds both terms, the
    // whole-query pass contributes nothing, and the IDF pass alone decides the order.
    expect(rankOf(suggesting, "ADR-PROJ-0200")).toBe(1);
    expect(rankOf(strict, "ADR-PROJ-0200")).toBe(0);
    expect(suggesting).toHaveLength(7);
    expect(strict).toHaveLength(6);
  });
});

describe("search — the `match` map", () => {
  beforeEach(() => {
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0001-narwhal.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0001",
        title: "Narwhal review",
        summary: "Narwhal capacity",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-01-01",
      },
      "# Narwhal review\n\nBody.",
    );
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0002-platform.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0002",
        title: "Platform review",
        summary: "Platform capacity",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-01-02",
      },
      "# Platform review\n\nBody.",
    );
    ws.reset();
  });

  it("records the RAW query string, once per matched field, for a whole-query hit", async () => {
    const results = await search(ws.engine, "narwhal platform", cfg(), { limit: 10 });
    // One entry per field, and the value is the untouched query — not the matched word.
    expect(results.find(r => r.id === "ADR-PROJ-0001")!.match).toEqual({
      title: ["narwhal platform"],
      summary: ["narwhal platform"],
      body: ["narwhal platform"],
    });
  });

  it("records the query word, not the encoded token, when only the IDF pass matched", async () => {
    // The IDF pass records the ORIGINAL query word that produced the match, not the
    // encoder's LatinBalance token — so a caller reading `match` to highlight the hit gets
    // "narwhal", the word they typed, rather than "marfhal". Part of the exported
    // SearchResult contract (the `search` MCP tool renders only id/title/snippet/score).
    const results = await search(ws.engine, "narwhal platform", cfg(), { limit: 10, suggest: false });
    expect(results.find(r => r.id === "ADR-PROJ-0001")!.match).toEqual({
      title: ["narwhal"],
      summary: ["narwhal"],
      body: ["narwhal"],
    });
    expect(results.find(r => r.id === "ADR-PROJ-0002")!.match).toEqual({
      title: ["platform"],
      summary: ["platform"],
      body: ["platform"],
    });
  });
});

// ── search — thresholds and limits ───────────────────────────────────────────

describe("search — minScore is an inclusive floor", () => {
  it("keeps a result scoring exactly minScore and drops it one nudge above", async () => {
    seedFieldWeights(ws);

    const baseline = await search(ws.engine, "wolverine", cfg(), { limit: 10 });
    const weakest = baseline[baseline.length - 1];
    expect(weakest.id).toBe("ADR-PROJ-0002");

    const atFloor = await search(ws.engine, "wolverine", { ...cfg(), minScore: weakest.score }, { limit: 10 });
    expect(ids(atFloor)).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0002"]);

    const aboveFloor = await search(
      ws.engine,
      "wolverine",
      { ...cfg(), minScore: weakest.score + 1e-9 },
      { limit: 10 },
    );
    expect(ids(aboveFloor)).toEqual(["ADR-PROJ-0001"]);
  });
});

describe("search — the limit boundary", () => {
  it("returns nothing for limit 0", async () => {
    seedFieldWeights(ws);
    expect(ids(await search(ws.engine, "wolverine", cfg()))).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0002"]);
    // 0 is not nullish, so it does not fall through to the default of 20.
    expect(await search(ws.engine, "wolverine", cfg(), { limit: 0 })).toEqual([]);
  });

  it("clamps a negative limit to 0", async () => {
    seedFieldWeights(ws);
    // A negative limit is clamped to 0 (Math.max(0, limit)) rather than reaching
    // Array.slice(0, limit) as an offset from the end — so limit -1 returns nothing, not
    // everything but the weakest hit.
    expect(ids(await search(ws.engine, "wolverine", cfg(), { limit: -1 }))).toEqual([]);
    expect(ids(await search(ws.engine, "wolverine", cfg(), { limit: 20 }))).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0002"]);
  });
});

/** Mark the ADR status `accepted` as not live, so its documents take the retired penalty. */
function retireAccepted(ws: TempWorkspace): void {
  const config = presetConfig();
  for (const s of config.types.adr.statuses) if (s.name === "accepted") s.live = false;
  ws.writeRaw(join(ws.root, "docs-mcp.config.json"), JSON.stringify(config));
  ws.reloadConfig();
}

describe("search — the retired penalty follows the live flag, whatever the status", () => {
  it("multiplies the blended score by the retired penalty when the hit's status is not live", async () => {
    seedFieldWeights(ws);
    // Both fixtures are `accepted`, live in the shipped config; retire it for this test.
    retireAccepted(ws);
    const penalised = await search(ws.engine, "wolverine", { ...cfg(), retiredPenalty: 0.5 }, { limit: 10 });
    expect(ids(penalised)).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0002"]);
    expect(penalised[0].score).toBe(0.5);
    expect(penalised[1].score).toBeCloseTo(1 / 6, 12);
  });

  it("removes a document entirely at a penalty of 0, because 0 is below minScore", async () => {
    seedFieldWeights(ws);
    expect(ids(await search(ws.engine, "wolverine", cfg(), { limit: 10 }))).toHaveLength(2);
    retireAccepted(ws);
    expect(await search(ws.engine, "wolverine", { ...cfg(), retiredPenalty: 0 }, { limit: 10 })).toEqual([]);
  });
});

// ── search — native tag filters ──────────────────────────────────────────────

describe("search — native tag filters", () => {
  it("intersects: two filters AND together to the documents matching both", async () => {
    seedFilters(ws);

    // Controls — each filter on its own narrows correctly.
    invalidateIndex(ws.engine);
    expect(ids(await search(ws.engine, "wolverine", cfg(), { initiative: "my-initiative", limit: 10 })).sort()).toEqual(
      ["ADR-PROJ-0001", "RFC-PROJ-0001"],
    );
    invalidateIndex(ws.engine);
    expect(ids(await search(ws.engine, "wolverine", cfg(), { docType: "adr", limit: 10 })).sort()).toEqual([
      "ADR-OPS-0001",
      "ADR-PROJ-0001",
    ]);

    // Combining them narrows to ADR-PROJ-0001, the only my-initiative ADR — the restricts
    // are AND'd over the documents' own fields, not OR'd through FlexSearch's tag object.
    invalidateIndex(ws.engine);
    const combined = await search(ws.engine, "wolverine", cfg(), {
      initiative: "my-initiative",
      docType: "adr",
      limit: 10,
    });
    expect(ids(combined).sort()).toEqual(["ADR-PROJ-0001"]);

    invalidateIndex(ws.engine);
    const withStatus = await search(ws.engine, "wolverine", cfg(), {
      initiative: "my-initiative",
      status: "accepted",
      limit: 10,
    });
    expect(ids(withStatus).sort()).toEqual(["ADR-PROJ-0001"]);
  });

  it("returns nothing for a filter value no document carries", async () => {
    seedFilters(ws);

    // Control — the same filter key with a value one document does carry narrows to it.
    invalidateIndex(ws.engine);
    expect(ids(await search(ws.engine, "wolverine", cfg(), { status: "proposed", limit: 10 }))).toEqual([
      "RFC-PROJ-0001",
    ]);

    // An unsatisfiable restrict yields the empty set: the AND post-filter drops every
    // document, rather than FlexSearch dropping the filter and returning the whole corpus.
    invalidateIndex(ws.engine);
    expect(ids(await search(ws.engine, "wolverine", cfg(), { initiative: "does-not-exist", limit: 10 }))).toEqual([]);
    invalidateIndex(ws.engine);
    expect(ids(await search(ws.engine, "wolverine", cfg(), { status: "does-not-exist", limit: 10 }))).toEqual([]);
  });

  it("returns nothing for a provenance restrict no document satisfies", async () => {
    seedFilters(ws);
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0002-derived.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0002",
        title: "Wolverine notes",
        summary: "Wolverine notes",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search", "provenance/derived"],
        date: "2026-01-04",
      },
      "# Wolverine notes\n\nBody text.",
    );
    ws.reset();

    // Control — the one grade a document actually carries filters correctly.
    invalidateIndex(ws.engine);
    expect(ids(await search(ws.engine, "wolverine", cfg(), { provenance: "provenance/derived", limit: 10 }))).toEqual([
      "ADR-PROJ-0002",
    ]);

    // The trust filter (RFC-KI-0008): asking for owner-validated documents in a corpus
    // that holds none now returns the empty set, not every document unmarked.
    invalidateIndex(ws.engine);
    expect(
      ids(await search(ws.engine, "wolverine", cfg(), { provenance: "provenance/first-party", limit: 10 })),
    ).toEqual([]);
  });
});

// ── search — index lifecycle ─────────────────────────────────────────────────

describe("search — a stale index against a fresher document store", () => {
  it("drops a hit whose document has disappeared from the store", async () => {
    const { bodyDoc } = seedFieldWeights(ws);

    invalidateIndex(ws.engine);
    expect(ids(await search(ws.engine, "wolverine", cfg(), { limit: 10 }))).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0002"]);

    // Delete the file and refresh ONLY the document store: the cached index still
    // holds the deleted id (30s TTL not elapsed), so the id comes back from
    // searchAsync and has to be dropped on the `docsById` lookup miss.
    rmSync(bodyDoc);
    await getAllDocuments(ws.engine, true);

    expect(ids(await search(ws.engine, "wolverine", cfg(), { limit: 10 }))).toEqual(["ADR-PROJ-0001"]);
  });
});

// ── currency.resolveCurrentId ────────────────────────────────────────────────
//
// Exercised directly rather than through search(ws.engine): the cases below (unknown id,
// non-stale statuses, a successor outside the corpus, an off-start cycle) cannot be
// reached from a query, because the head document has to match the query first.

describe("resolveCurrentId — when no annotation is produced", () => {
  const map = (docs: DocumentEntry[]): Map<string, DocumentEntry> => new Map(docs.map(d => [d.id, d]));

  it("returns null for a current document, an unknown id, and a stale document with no successor", () => {
    expect(
      resolveCurrentId("A", map([entry({ id: "A", status: "accepted", succeeded_by: ["B"] }), entry({ id: "B" })])),
    ).toBeNull();
    expect(resolveCurrentId("ZZZ", map([entry({ id: "A", status: "accepted" })]))).toBeNull();
    expect(resolveCurrentId("A", map([entry({ id: "A", status: "superseded" })]))).toBeNull();
  });

  it("treats only `superseded` and `archived` as stale — a rejected document is never annotated", () => {
    const docs = [entry({ id: "B", status: "accepted" })];
    expect(resolveCurrentId("A", map([entry({ id: "A", status: "archived", succeeded_by: ["B"] }), ...docs]))).toBe(
      "B",
    );
    // `rejected` carries the same penalty as the stale statuses in search scoring, but
    // it is not a supersession, so its succeeded_by is deliberately not followed.
    expect(
      resolveCurrentId("A", map([entry({ id: "A", status: "rejected", succeeded_by: ["B"] }), ...docs])),
    ).toBeNull();
    expect(resolveCurrentId("A", map([entry({ id: "A", status: "draft", succeeded_by: ["B"] }), ...docs]))).toBeNull();
  });
});

describe("resolveCurrentId — chain walking", () => {
  const map = (docs: DocumentEntry[]): Map<string, DocumentEntry> => new Map(docs.map(d => [d.id, d]));

  it("follows only the FIRST successor when several are named", () => {
    const docs = map([
      entry({ id: "A", status: "superseded", succeeded_by: ["B", "C"] }),
      entry({ id: "B", status: "accepted" }),
      entry({ id: "C", status: "accepted" }),
    ]);
    expect(resolveCurrentId("A", docs)).toBe("B");
  });

  it("returns a successor id that is not in the corpus at all", () => {
    // The walk stops at the first unresolvable hop and hands back the dangling id, so
    // `currentId` can name a document the caller cannot then read. validate's xref
    // checks are what catch the dangling reference; search does not re-check it.
    expect(resolveCurrentId("A", map([entry({ id: "A", status: "superseded", succeeded_by: ["GHOST"] })]))).toBe(
      "GHOST",
    );
  });

  it("returns null when the chain dead-ends on a still-superseded doc", () => {
    // `currentId` is rendered as "→ current: <id>", so a chain that ends on a superseded
    // document with no successor returns null (no current replacement is known) rather
    // than that second stale document, matching what the field claims.
    const docs = map([
      entry({ id: "A", status: "superseded", succeeded_by: ["B"] }),
      entry({ id: "B", status: "superseded" }),
    ]);
    expect(resolveCurrentId("A", docs)).toBeNull();
  });

  it("terminates on a cycle that does not include the start, returning a cycle member", () => {
    // A → B → C → B. The guard fires on B's second visit; the same "last hop wins"
    // rule then surfaces a superseded document as the current one.
    const docs = map([
      entry({ id: "A", status: "superseded", succeeded_by: ["B"] }),
      entry({ id: "B", status: "superseded", succeeded_by: ["C"] }),
      entry({ id: "C", status: "superseded", succeeded_by: ["B"] }),
    ]);
    expect(resolveCurrentId("A", docs)).toBe("B");
  });

  it("returns null for self-supersession and for a 3-cycle back to the start", () => {
    expect(resolveCurrentId("A", map([entry({ id: "A", status: "superseded", succeeded_by: ["A"] })]))).toBeNull();
    const threeCycle = map([
      entry({ id: "A", status: "superseded", succeeded_by: ["B"] }),
      entry({ id: "B", status: "superseded", succeeded_by: ["C"] }),
      entry({ id: "C", status: "superseded", succeeded_by: ["A"] }),
    ]);
    expect(resolveCurrentId("A", threeCycle)).toBeNull();
  });
});
