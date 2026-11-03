import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { search, invalidateIndex, type SearchResult } from "../search.js";
import { getAllDocuments } from "../../documents/store.js";
import type { ResolvedConfig } from "../../../kernel/config/resolve.js";
import { TempWorkspace } from "@docs-mcp/test-utils";

// ─────────────────────────────────────────────────────────────────────────────
// index-builder.search / invalidateIndex
//
// The FlexSearch index is a module-level singleton with a 30s TTL. Each test gets
// a fresh TempWorkspace (its constructor + cleanup call reset() → invalidateIndex +
// invalidateCache), so the index/doc caches never leak across tests within this
// forked process.
// ─────────────────────────────────────────────────────────────────────────────

let ws: TempWorkspace;

/** Standard corpus: three docs that all match "platform" in title+summary, spread
 *  across two initiatives, two doc_types, and two statuses. */
function seed(w: TempWorkspace): void {
  w.addInitiative("my-initiative", {
    adr_prefix: "ADR-PROJ",
    tags: ["topic/search", "kind/decision"],
    recommends: ["summary"],
  });
  w.addInitiative("other-initiative", {
    adr_prefix: "ADR-OPS",
    tags: ["topic/ops", "kind/ops"],
    recommends: ["summary"],
  });

  // 1) my-initiative / adr / accepted
  w.writeSource(
    "my-initiative/decisions/accepted/ADR-PROJ-0001-platform-search.md",
    {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "Platform search architecture",
      summary: "How the platform indexes documents for retrieval",
      status: "accepted",
      initiative: "my-initiative",
      tags: ["topic/search"],
      date: "2026-01-01",
    },
    "# Platform search architecture\n\nThe search subsystem builds a FlexSearch index.",
  );

  // 2) my-initiative / rfc / proposed
  w.writeSource(
    "my-initiative/proposals/RFC-PROJ-0001-platform-migration.md",
    {
      doc_type: "rfc",
      id: "RFC-PROJ-0001",
      title: "Platform migration proposal",
      summary: "A proposal to migrate the platform to a new host",
      status: "proposed",
      initiative: "my-initiative",
      tags: ["kind/decision"],
      date: "2026-01-02",
    },
    "# Platform migration proposal\n\nMigrate incrementally.",
  );

  // 3) other-initiative / adr / accepted
  w.writeSource(
    "other-initiative/decisions/accepted/ADR-OPS-0001-platform-ops.md",
    {
      doc_type: "adr",
      id: "ADR-OPS-0001",
      title: "Platform operations runbook",
      summary: "Operating the platform in production environments",
      status: "accepted",
      initiative: "other-initiative",
      tags: ["topic/ops"],
      date: "2026-01-03",
    },
    "# Platform operations runbook\n\nOn-call rotation and alerts.",
  );

  w.reset();
}

function cfg(): ResolvedConfig["search"] {
  return ws.engine.config.search;
}

function byId(results: SearchResult[], id: string): SearchResult | undefined {
  return results.find(r => r.id === id);
}

beforeEach(() => {
  ws = new TempWorkspace();
  seed(ws);
});

afterEach(() => ws?.cleanup());

describe("search — matching by field", () => {
  it("matches a document by a distinctive title token", async () => {
    const results = await search(ws.engine, "architecture", cfg());
    const hit = byId(results, "ADR-PROJ-0001");
    expect(hit).toBeDefined();
    expect(hit!.title).toBe("Platform search architecture");
    expect(hit!.doc_type).toBe("adr");
    expect(hit!.status).toBe("accepted");
    expect(hit!.initiative).toBe("my-initiative");
    expect(hit!.score).toBeGreaterThan(0);
    // match records which field(s) matched, keyed to the query string.
    expect(Object.keys(hit!.match)).toContain("title");
    expect(hit!.match.title).toEqual(["architecture"]);
  });

  it("matches a document by a distinctive summary token", async () => {
    const results = await search(ws.engine, "retrieval", cfg());
    const hit = byId(results, "ADR-PROJ-0001");
    expect(hit).toBeDefined();
    expect(Object.keys(hit!.match)).toContain("summary");
    expect(hit!.summary).toContain("indexes documents");
  });

  it("returns an empty array for an empty query", async () => {
    const results = await search(ws.engine, "", cfg());
    expect(Array.isArray(results)).toBe(true);
    expect(results).toHaveLength(0);
  });

  it("returns an empty array when nothing matches", async () => {
    const results = await search(ws.engine, "zzznotarealtokenqqq", cfg());
    expect(results).toHaveLength(0);
  });

  it("returns the SearchResult shape with all expected fields", async () => {
    const results = await search(ws.engine, "platform", cfg());
    expect(results.length).toBeGreaterThan(0);
    const r = results[0];
    expect(r).toHaveProperty("id");
    expect(r).toHaveProperty("score");
    expect(r).toHaveProperty("title");
    expect(r).toHaveProperty("doc_type");
    expect(r).toHaveProperty("status");
    expect(r).toHaveProperty("initiative");
    expect(r).toHaveProperty("tags");
    expect(r).toHaveProperty("summary");
    expect(r).toHaveProperty("bodyExcerpt");
    expect(r).toHaveProperty("match");
    expect(Array.isArray(r.tags)).toBe(true);
  });

  it("sorts results by aggregated score, descending", async () => {
    const results = await search(ws.engine, "platform", cfg());
    expect(results.length).toBeGreaterThan(1);
    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
    }
  });
});

describe("search — native tag filters (opts)", () => {
  it("narrows to a single initiative", async () => {
    const results = await search(ws.engine, "platform", cfg(), { initiative: "my-initiative" });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(r => r.initiative === "my-initiative")).toBe(true);
    expect(byId(results, "ADR-PROJ-0001")).toBeDefined();
    expect(byId(results, "RFC-PROJ-0001")).toBeDefined();
    // other-initiative doc filtered out
    expect(byId(results, "ADR-OPS-0001")).toBeUndefined();
  });

  it("narrows to a single doc_type", async () => {
    const results = await search(ws.engine, "platform", cfg(), { docType: "rfc" });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(r => r.doc_type === "rfc")).toBe(true);
    expect(byId(results, "RFC-PROJ-0001")).toBeDefined();
    expect(byId(results, "ADR-PROJ-0001")).toBeUndefined();
  });

  it("narrows to a single status", async () => {
    const results = await search(ws.engine, "platform", cfg(), { status: "accepted" });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(r => r.status === "accepted")).toBe(true);
    expect(byId(results, "RFC-PROJ-0001")).toBeUndefined(); // proposed
  });

  it("narrows to a status set with OR semantics", async () => {
    const results = await search(ws.engine, "platform", cfg(), { status: ["accepted", "proposed"] });
    expect(byId(results, "ADR-PROJ-0001")).toBeDefined(); // accepted
    expect(byId(results, "RFC-PROJ-0001")).toBeDefined(); // proposed
  });

  it("excludes statuses", async () => {
    const results = await search(ws.engine, "platform", cfg(), { excludeStatus: ["proposed"] });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(r => r.status !== "proposed")).toBe(true);
    expect(byId(results, "RFC-PROJ-0001")).toBeUndefined();
  });

  it("ANDs status and excludeStatus", async () => {
    const results = await search(ws.engine, "platform", cfg(), {
      status: ["accepted", "proposed"],
      excludeStatus: ["proposed"],
    });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(r => r.status === "accepted")).toBe(true);
  });

  it("treats an empty status array as no filter", async () => {
    const unfiltered = await search(ws.engine, "platform", cfg());
    const empty = await search(ws.engine, "platform", cfg(), { status: [], excludeStatus: [] });
    expect(empty.map(r => r.id)).toEqual(unfiltered.map(r => r.id));
  });

  it("filters by tags with OR semantics", async () => {
    const results = await search(ws.engine, "platform", cfg(), { tags: ["topic/ops"] });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(r => r.tags.includes("topic/ops"))).toBe(true);
    expect(byId(results, "ADR-OPS-0001")).toBeDefined();
    expect(byId(results, "ADR-PROJ-0001")).toBeUndefined();
  });

  it("returns nothing when a tag filter matches no document", async () => {
    const results = await search(ws.engine, "platform", cfg(), { tags: ["topic/does-not-exist"] });
    expect(results).toHaveLength(0);
  });
});

describe("search — limit", () => {
  it("caps the number of results at opts.limit", async () => {
    const all = await search(ws.engine, "platform", cfg());
    expect(all.length).toBeGreaterThan(1);

    const capped = await search(ws.engine, "platform", cfg(), { limit: 1 });
    expect(capped).toHaveLength(1);
  });
});

describe("search — minScore threshold", () => {
  it("drops every result when minScore is set above any achievable score", async () => {
    const high = { ...cfg(), minScore: 1000 };
    const results = await search(ws.engine, "platform", high);
    expect(results).toHaveLength(0);
  });

  it("keeps results with the default minScore", async () => {
    const results = await search(ws.engine, "platform", cfg());
    expect(results.length).toBeGreaterThan(0);
  });
});

describe("search — status penalties", () => {
  it("demotes a stale (superseded) doc but keeps it when its raw score survives the penalty", async () => {
    // Unique term "quokka" appears only in this superseded doc's title + summary,
    // so it is the sole match and its raw score is high enough that score*0.1 > minScore.
    ws.writeSource(
      "my-initiative/decisions/superseded/ADR-PROJ-0009-quokka.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0009",
        title: "Quokka legacy blueprint",
        summary: "The quokka blueprint has been retired",
        status: "superseded",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2025-06-01",
      },
      "# Quokka legacy blueprint\n\nSuperseded design.",
    );
    ws.reset();

    // Baseline: no penalties. Build index once (this call), reuse for the penalized
    // call — penalties/minScore are applied post-search so the shared index is fine.
    const unpenalized = await search(ws.engine, "quokka", { ...cfg(), statusPenalties: {} });
    const base = byId(unpenalized, "ADR-PROJ-0009");
    expect(base).toBeDefined();

    // Default config penalises superseded by ×0.1.
    const penalized = await search(ws.engine, "quokka", cfg());
    const dem = byId(penalized, "ADR-PROJ-0009");
    expect(dem).toBeDefined();
    expect(dem!.status).toBe("superseded");
    expect(dem!.score).toBeLessThan(base!.score);
    expect(dem!.score).toBeCloseTo(base!.score * 0.1, 6);
  });

  it("drops a stale doc entirely when the penalty pushes its score below minScore", async () => {
    // Unique term "wombat" only in the body → low raw score (body weight). After the
    // ×0.1 superseded penalty it falls under minScore (0.15) and is dropped.
    ws.writeSource(
      "my-initiative/decisions/superseded/ADR-PROJ-0010-wombat.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0010",
        title: "Retired subsystem",
        status: "superseded",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2025-06-02",
      },
      "# Retired subsystem\n\nThe wombat subsystem is deprecated and unused.",
    );
    ws.reset();

    const unpenalized = await search(ws.engine, "wombat", { ...cfg(), statusPenalties: {} });
    expect(byId(unpenalized, "ADR-PROJ-0010")).toBeDefined();

    const penalized = await search(ws.engine, "wombat", cfg());
    expect(byId(penalized, "ADR-PROJ-0010")).toBeUndefined();
  });
});

describe("search — bodyExcerpt fallback", () => {
  it("derives a bodyExcerpt (heading stripped) only when summary is empty", async () => {
    ws.writeSource(
      "my-initiative/evidence/EVID-PROJ-0001-hedgehog.md",
      {
        doc_type: "evidence",
        id: "EVID-PROJ-0001",
        title: "Hedgehog telemetry findings",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-02-01",
      },
      "# Hedgehog telemetry findings\n\nThe hedgehog telemetry pipeline recorded anomalies across regions and needed deeper analysis of the collected metrics.",
    );
    ws.reset();

    const results = await search(ws.engine, "hedgehog", cfg());
    const hit = byId(results, "EVID-PROJ-0001");
    expect(hit).toBeDefined();
    expect(hit!.summary).toBe("");
    expect(hit!.bodyExcerpt.length).toBeGreaterThan(0);
    expect(hit!.bodyExcerpt.length).toBeLessThanOrEqual(150);
    // The leading markdown heading is stripped (the strip regex tolerates the leading
    // newline gray-matter leaves), so the excerpt starts with the first prose line.
    expect(hit!.bodyExcerpt.startsWith("#")).toBe(false);
    expect(hit!.bodyExcerpt.startsWith("The hedgehog telemetry pipeline")).toBe(true);
  });

  it("leaves bodyExcerpt empty when a summary is present", async () => {
    const results = await search(ws.engine, "architecture", cfg());
    const hit = byId(results, "ADR-PROJ-0001");
    expect(hit).toBeDefined();
    expect(hit!.summary.length).toBeGreaterThan(0);
    expect(hit!.bodyExcerpt).toBe("");
  });
});

describe("search — currency annotation (currentId)", () => {
  it("annotates a superseded hit with its current replacement id", async () => {
    ws.writeSource(
      "my-initiative/decisions/superseded/ADR-PROJ-0020-platypus.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0020",
        title: "Platypus legacy design",
        summary: "The platypus design has been retired",
        status: "superseded",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2025-05-01",
        succeeded_by: ["ADR-PROJ-0021"],
      },
      "# Platypus legacy design\n\nOld.",
    );
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0021-platypus-current.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0021",
        title: "Current platform design",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-05-01",
      },
      "# Current platform design\n\nNew.",
    );
    ws.reset();

    const hit = byId(await search(ws.engine, "platypus", cfg()), "ADR-PROJ-0020");
    expect(hit).toBeDefined();
    expect(hit!.status).toBe("superseded");
    expect(hit!.currentId).toBe("ADR-PROJ-0021");
  });

  it("leaves currentId undefined for a current (non-superseded) hit", async () => {
    const hit = byId(await search(ws.engine, "architecture", cfg()), "ADR-PROJ-0001");
    expect(hit).toBeDefined();
    expect(hit!.status).toBe("accepted");
    expect(hit!.currentId).toBeUndefined();
  });

  it("follows a multi-hop succeeded_by chain to the latest replacement", async () => {
    ws.writeSource(
      "my-initiative/decisions/superseded/ADR-PROJ-0030-axolotl.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0030",
        title: "Axolotl v1 design",
        summary: "The axolotl v1 design is superseded",
        status: "superseded",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2025-01-01",
        succeeded_by: ["ADR-PROJ-0031"],
      },
      "# Axolotl v1\n\nOld.",
    );
    // Mid/end of the chain deliberately do NOT contain the query term — resolveCurrentId
    // walks the doc store, not query matches, so only the head doc needs to match.
    ws.writeSource(
      "my-initiative/decisions/superseded/ADR-PROJ-0031-interim.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0031",
        title: "Interim design revision",
        status: "superseded",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2025-06-01",
        succeeded_by: ["ADR-PROJ-0032"],
      },
      "# Interim design revision\n\nAlso old.",
    );
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0032-final.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0032",
        title: "Final accepted design",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-06-01",
      },
      "# Final accepted design\n\nCurrent.",
    );
    ws.reset();

    const hit = byId(await search(ws.engine, "axolotl", cfg()), "ADR-PROJ-0030");
    expect(hit).toBeDefined();
    expect(hit!.currentId).toBe("ADR-PROJ-0032");
  });

  it("terminates without annotating on a supersession cycle", async () => {
    ws.writeSource(
      "my-initiative/decisions/superseded/ADR-PROJ-0040-tarsier.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0040",
        title: "Tarsier design A",
        summary: "The tarsier design A is superseded",
        status: "superseded",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2025-02-01",
        succeeded_by: ["ADR-PROJ-0041"],
      },
      "# Tarsier A\n\nCycle.",
    );
    ws.writeSource(
      "my-initiative/decisions/superseded/ADR-PROJ-0041-tarsier-b.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0041",
        title: "Tarsier design B",
        status: "superseded",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2025-03-01",
        succeeded_by: ["ADR-PROJ-0040"],
      },
      "# Tarsier B\n\nCycle back.",
    );
    ws.reset();

    // A 2-cycle resolves back to the start, so no valid current replacement exists;
    // the cycle guard must return (not hang) and leave currentId unset.
    const hit = byId(await search(ws.engine, "tarsier", cfg()), "ADR-PROJ-0040");
    expect(hit).toBeDefined();
    expect(hit!.currentId).toBeUndefined();
  });
});

describe("search — aliases (RFC-KI-0007)", () => {
  it("finds a document by an alias term absent from its title/summary/body", async () => {
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0050-auth.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0050",
        title: "Authentication architecture",
        summary: "How the platform authenticates users",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-01-01",
        aliases: ["zephyrpost", "single-sign-on"],
      },
      "# Authentication architecture\n\nThe platform issues tokens.",
    );
    ws.reset();

    // "zephyrpost" appears only as an alias — folded into the indexed body.
    const hit = byId(await search(ws.engine, "zephyrpost", cfg()), "ADR-PROJ-0050");
    expect(hit).toBeDefined();
    expect(hit!.title).toBe("Authentication architecture");
  });

  it("does not leak alias terms into the returned snippet/body", async () => {
    ws.writeSource(
      "my-initiative/evidence/EVID-PROJ-0050-noise.md",
      {
        doc_type: "evidence",
        id: "EVID-PROJ-0050",
        title: "Latency findings",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-01-02",
        aliases: ["zephyrpost"],
      },
      "# Latency findings\n\nThe kestrel probe measured tail latency across regions.",
    );
    ws.reset();

    // No summary → bodyExcerpt derives from the clean body, which must NOT contain the alias.
    const hit = byId(await search(ws.engine, "kestrel", cfg()), "EVID-PROJ-0050");
    expect(hit).toBeDefined();
    expect(hit!.summary).toBe("");
    expect(hit!.bodyExcerpt).not.toContain("zephyrpost");
    expect(hit!.bodyExcerpt).toContain("kestrel probe");
  });
});

describe("search — provenance native filter (RFC-KI-0008)", () => {
  it("restricts results to docs carrying the requested provenance tag", async () => {
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0060-fp.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0060",
        title: "Platform ledger design",
        summary: "Owner-validated platform ledger",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search", "provenance/first-party"],
        date: "2026-01-01",
      },
      "# Platform ledger\n\nDesign.",
    );
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0061-derived.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0061",
        title: "Platform ledger notes",
        summary: "Derived platform ledger notes",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search", "provenance/derived"],
        date: "2026-01-02",
      },
      "# Platform ledger notes\n\nNotes.",
    );
    ws.reset();

    const fp = await search(ws.engine, "platform", cfg(), { provenance: "provenance/first-party" });
    expect(byId(fp, "ADR-PROJ-0060")).toBeDefined();
    expect(byId(fp, "ADR-PROJ-0061")).toBeUndefined(); // different provenance grade
    expect(byId(fp, "ADR-PROJ-0001")).toBeUndefined(); // base seed doc: no provenance tag
    expect(fp.every(r => r.tags.includes("provenance/first-party"))).toBe(true);
  });

  it("applies provenance and tags restricts before the relevance limit — a low-ranked owner-validated doc survives a tight limit", async () => {
    // Four strong (title) matches with NO provenance tag.
    for (const n of [70, 71, 72, 73]) {
      ws.writeSource(
        `my-initiative/decisions/accepted/ADR-PROJ-00${n}-strong.md`,
        {
          doc_type: "adr",
          id: `ADR-PROJ-00${n}`,
          title: "Platform subsystem design",
          summary: "Platform subsystem design overview",
          status: "accepted",
          initiative: "my-initiative",
          tags: ["topic/search"],
          date: "2026-02-01",
        },
        "# Platform subsystem\n\nDetails.",
      );
    }
    // One WEAK match (query term only in the body) that IS owner-validated.
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0074-weak-fp.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0074",
        title: "Ledger reconciliation",
        summary: "Reconciliation routine",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search", "provenance/first-party"],
        date: "2026-02-02",
      },
      "# Ledger reconciliation\n\nThis routine runs on the platform nightly.",
    );
    ws.reset();

    // Native provenance filter: searchAsync restricts to first-party BEFORE the limit,
    // so the weak-but-validated doc is returned even with a tight limit.
    const native = await search(ws.engine, "platform", cfg(), { provenance: "provenance/first-party", limit: 3 });
    expect(byId(native, "ADR-PROJ-0074")).toBeDefined();

    // The `tags` OR-restrict is enforced in the same pre-limit filter, so the same
    // doc survives there too (it used to be lost to a post-limit filter). Unlike the
    // native path, `tags` cannot narrow the candidate pool, so the weak doc's score is
    // normalized against the strong matches and falls below the default minScore —
    // zero the threshold so this test pins only the filter-vs-limit ordering.
    const zeroFloor = { ...cfg(), minScore: 0 };
    const tagFilter = await search(ws.engine, "platform", zeroFloor, { tags: ["provenance/first-party"], limit: 3 });
    expect(byId(tagFilter, "ADR-PROJ-0074")).toBeDefined();
    expect(tagFilter.length).toBeLessThanOrEqual(3);
  });

  it("applies a status-set restrict before the relevance limit", async () => {
    // Four strong (title) matches, all accepted.
    for (const n of [80, 81, 82, 83]) {
      ws.writeSource(
        `my-initiative/decisions/accepted/ADR-PROJ-00${n}-strong.md`,
        {
          doc_type: "adr",
          id: `ADR-PROJ-00${n}`,
          title: "Platform subsystem design",
          summary: "Platform subsystem design overview",
          status: "accepted",
          initiative: "my-initiative",
          tags: ["topic/search"],
          date: "2026-02-01",
        },
        "# Platform subsystem\n\nDetails.",
      );
    }
    // One WEAK match (query term only in the body) that is proposed.
    ws.writeSource(
      "my-initiative/proposals/RFC-PROJ-0084-weak.md",
      {
        doc_type: "rfc",
        id: "RFC-PROJ-0084",
        title: "Ledger consolidation",
        summary: "Consolidation proposal",
        status: "proposed",
        initiative: "my-initiative",
        tags: ["kind/decision"],
        date: "2026-02-02",
      },
      "# Ledger consolidation\n\nConsolidate the platform ledgers.",
    );
    ws.reset();

    // A status set and an exclude set both restrict BEFORE the limit, so the weak
    // proposed doc is returned even when strong accepted docs fill the pool. minScore
    // is zeroed because exclude has no native narrowing: the weak doc's score is
    // normalized against the strong matches and would fall below the default floor.
    const zeroFloor = { ...cfg(), minScore: 0 };
    const bySet = await search(ws.engine, "platform", zeroFloor, { status: ["proposed"], limit: 3 });
    expect(byId(bySet, "RFC-PROJ-0084")).toBeDefined();

    const byExclude = await search(ws.engine, "platform", zeroFloor, { excludeStatus: ["accepted"], limit: 3 });
    expect(byId(byExclude, "RFC-PROJ-0084")).toBeDefined();
  });
});

describe("search — IDF relevance blend (wholeQueryWeight)", () => {
  /**
   * A corpus where one term is corpus-wide and one is rare. Every document says
   * "platform", only ADR-PROJ-0101 says "narwhal". A query carrying both terms must
   * rank the rare-term document first — that is the whole point of the IDF pass.
   */
  function seedRarity(w: TempWorkspace): void {
    for (let i = 1; i <= 6; i++) {
      w.writeSource(
        `my-initiative/decisions/accepted/ADR-PROJ-020${i}-platform-note-${i}.md`,
        {
          doc_type: "adr",
          id: `ADR-PROJ-020${i}`,
          title: `Platform note ${i}`,
          summary: "Platform platform platform notes about the platform",
          status: "accepted",
          initiative: "my-initiative",
          tags: ["topic/search"],
          date: "2026-02-01",
        },
        "# Platform note\n\nThe platform is discussed here at length.",
      );
    }
    w.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0101-narwhal.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0101",
        title: "Narwhal capacity review",
        summary: "Capacity planning for narwhal workloads",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-02-02",
      },
      "# Narwhal capacity review\n\nNarwhal throughput.",
    );
    w.reset();
  }

  const rankOf = (results: SearchResult[], id: string): number => {
    const i = results.findIndex(r => r.id === id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };

  it("promotes the rare-term document relative to IDF being off", async () => {
    seedRarity(ws);
    const blended = await search(ws.engine, "platform narwhal", cfg(), { limit: 10 });
    invalidateIndex(ws.engine);
    const idfOff = await search(ws.engine, "platform narwhal", { ...cfg(), wholeQueryWeight: 1 }, { limit: 10 });

    // The claim is comparative, not absolute. A document matching ONLY the rare term
    // earns at most (1 - wholeQueryWeight), because the whole-query pass contributes
    // nothing to it — so the blend improves its rank without guaranteeing it wins.
    expect(rankOf(blended, "ADR-PROJ-0101")).toBeLessThan(rankOf(idfOff, "ADR-PROJ-0101"));
  });

  it("wholeQueryWeight = 1 disables the IDF pass", async () => {
    seedRarity(ws);
    const blended = await search(ws.engine, "platform narwhal", cfg(), { limit: 10 });
    invalidateIndex(ws.engine);
    const idfOff = await search(ws.engine, "platform narwhal", { ...cfg(), wholeQueryWeight: 1 }, { limit: 10 });

    // Same corpus, same query — the only difference is whether term rarity is weighted,
    // so the two orderings must not be identical.
    expect(blended.map(r => r.id)).not.toEqual(idfOff.map(r => r.id));
  });

  it("keeps the status penalty applied after the blend", async () => {
    // ADR-OPS-0001 is accepted; make a rejected twin with the same distinctive term.
    ws.writeSource(
      "my-initiative/decisions/rejected/ADR-PROJ-0301-zebrafish.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0301",
        title: "Zebrafish indexing",
        summary: "Zebrafish indexing approach",
        status: "rejected",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-02-03",
      },
      "# Zebrafish indexing\n\nRejected approach.",
    );
    ws.reset();

    const penalised = await search(ws.engine, "zebrafish", cfg(), { limit: 10 });
    const hit = byId(penalised, "ADR-PROJ-0301");
    expect(hit).toBeDefined(); // demote, do not hide

    invalidateIndex(ws.engine);
    const unpenalised = await search(
      ws.engine,
      "zebrafish",
      { ...cfg(), statusPenalties: { archived: 1, superseded: 1, rejected: 1 } },
      { limit: 10 },
    );
    expect(byId(unpenalised, "ADR-PROJ-0301")!.score).toBeGreaterThan(hit!.score);
  });

  it("returns results for a query whose terms are all corpus-wide", async () => {
    seedRarity(ws);
    // Every term reaches most of the corpus, so the IDF pass contributes almost nothing.
    // The whole-query pass must still carry the result rather than the blend zeroing it.
    const results = await search(ws.engine, "platform", cfg(), { limit: 10 });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(r => r.score > 0)).toBe(true);
  });

  it("handles a query with no indexable terms without throwing", async () => {
    await expect(search(ws.engine, "!!! ??? ...", cfg(), { limit: 5 })).resolves.toBeInstanceOf(Array);
    await expect(search(ws.engine, "7 42", cfg(), { limit: 5 })).resolves.toBeInstanceOf(Array);
  });
});

describe("invalidateIndex", () => {
  it("forces the cached index to rebuild and pick up a newly written doc", async () => {
    // Prime the index against the base corpus.
    const first = await search(ws.engine, "platform", cfg());
    expect(first.length).toBeGreaterThan(0);

    // Write a new doc with a unique term WITHOUT resetting caches.
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0007-narwhal.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0007",
        title: "Narwhal platform notes",
        status: "accepted",
        initiative: "my-initiative",
        tags: ["topic/search"],
        date: "2026-03-01",
      },
      "# Narwhal platform notes\n\nNotes.",
    );

    // Refresh ONLY the document store; the index is still the stale cached one, so
    // the new doc is not yet searchable (30s index TTL not elapsed).
    await getAllDocuments(ws.engine, true);
    const stale = await search(ws.engine, "narwhal", cfg());
    expect(byId(stale, "ADR-PROJ-0007")).toBeUndefined();

    // Explicitly invalidate the index → next search rebuilds from current docs.
    invalidateIndex(ws.engine);
    const fresh = await search(ws.engine, "narwhal", cfg());
    expect(byId(fresh, "ADR-PROJ-0007")).toBeDefined();
  });
});
