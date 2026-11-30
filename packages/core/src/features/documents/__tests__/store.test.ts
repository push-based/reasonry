import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { getAllDocuments, getDocumentById, invalidateCache } from "../store.js";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";

// document-store loads/caches/resolves docs from the config-driven workspace.
// Every test uses an isolated on-disk TempWorkspace (cwd + singletons reset).

let ws: TempWorkspace;

beforeEach(() => {
  ws = new TempWorkspace();
  ws.addInitiative("my-initiative", {
    prefix: "PROJ",
    tags: ["topic/x", "kind/decision"],
    recommends: ["summary"],
  });
});

afterEach(() => {
  ws.cleanup();
});

/** Write one source doc of each scanned kind into my-initiative. */
function seedAllTypes(): void {
  ws.writeSource(
    "my-initiative/decisions/DEC-PROJ-0001-alpha.md",
    {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "Alpha decision",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
      tags: ["topic/x"],
    },
    "# Alpha\ndecision body",
  );
  ws.writeSource(
    "my-initiative/questions/Q-0001-beta.md",
    {
      doc_type: "question",
      id: "Q-0001",
      title: "Beta proposal",
      status: "proposed",
      initiative: "my-initiative",
      date: "2026-01-02",
      tags: ["topic/x"],
    },
    "# Beta",
  );
  ws.writeSource(
    "my-initiative/evidence/EVID-0001-gamma.md",
    {
      doc_type: "evidence",
      id: "EVID-0001",
      title: "Gamma evidence",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-03",
      tags: ["topic/x"],
    },
    "# Gamma",
  );
  ws.writeSource(
    "my-initiative/context/CONTEXT-ARCH.md",
    {
      doc_type: "context",
      id: "CONTEXT-ARCH",
      title: "Arch context",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-04",
    },
    "# Arch",
  );
  ws.writeSource(
    "my-initiative/plan/PLAN-Q1.md",
    {
      doc_type: "plan",
      id: "PLAN-Q1",
      title: "Q1 plan",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-05",
    },
    "# Plan",
  );
}

describe("getAllDocuments", () => {
  it("returns entries for source docs across decisions/questions/evidence/context/plan", async () => {
    seedAllTypes();
    const docs = await getAllDocuments(ws.engine, true);

    const byType = new Map(docs.map(d => [d.doc_type, d]));
    expect([...byType.keys()].sort()).toEqual(["context", "decision", "evidence", "plan", "question"]);

    // Five docs (one per scanned subdir), no more.
    expect(docs).toHaveLength(5);
  });

  it("exposes FLAT fields (no nested .frontmatter) mapped from the doc", async () => {
    seedAllTypes();
    const docs = await getAllDocuments(ws.engine, true);

    const decision = docs.find(d => d.id === "DEC-PROJ-0001");
    expect(decision).toBeDefined();
    expect((decision as unknown as Record<string, unknown>).frontmatter).toBeUndefined();
    expect(decision!.doc_type).toBe("decision");
    expect(decision!.title).toBe("Alpha decision");
    expect(decision!.status).toBe("accepted");
    expect(decision!.initiative).toBe("my-initiative");
    expect(decision!.tags).toEqual(["topic/x"]);
    expect(decision!.date).toBe("2026-01-01");
    expect(decision!.body).toContain("decision body");
    expect(decision!.raw).toContain("DEC-PROJ-0001");
    expect(decision!.relativePath).toContain("decisions/DEC-PROJ-0001");
    // path is absolute, relativePath is cwd-relative.
    expect(decision!.path).toContain(decision!.relativePath);
  });

  it("defaults missing optional fields to empty strings / empty tags", async () => {
    // Only id+title present — everything else omitted from frontmatter.
    ws.writeSource("my-initiative/evidence/EVID-0002-bare.md", { id: "EVID-0002", title: "Bare" });
    const docs = await getAllDocuments(ws.engine, true);
    const bare = docs.find(d => d.id === "EVID-0002");
    expect(bare).toBeDefined();
    expect(bare!.doc_type).toBe("unknown"); // fm.doc_type ?? "unknown"
    expect(bare!.summary).toBe("");
    expect(bare!.status).toBe("");
    expect(bare!.initiative).toBe("");
    expect(bare!.date).toBe("");
    expect(bare!.tags).toEqual([]);
  });

  it("skips docs that have neither id nor title", async () => {
    ws.writeSource(
      "my-initiative/evidence/EVID-0003-noid.md",
      { doc_type: "evidence", status: "accepted", initiative: "my-initiative" },
      "# No id or title",
    );
    const docs = await getAllDocuments(ws.engine, true);
    // The idless/titleless doc is dropped by toEntry() → not present.
    expect(docs.find(d => d.raw.includes("No id or title"))).toBeUndefined();
  });
});

describe("per-initiative id namespacing", () => {
  it("namespaces charter/context/plan ids as <initiative>/<ID>", async () => {
    seedAllTypes();
    const docs = await getAllDocuments(ws.engine, true);

    const ctx = docs.find(d => d.doc_type === "context");
    const plan = docs.find(d => d.doc_type === "plan");
    expect(ctx!.id).toBe("my-initiative/CONTEXT-ARCH");
    expect(plan!.id).toBe("my-initiative/PLAN-Q1");
  });

  it("does NOT namespace decision/question/evidence ids (they stay bare)", async () => {
    // Only charter/context/plan are namespaced (PER_INITIATIVE_TYPES) because their
    // ids (CHARTER, CONTEXT-*, PLAN-*) repeat across initiatives. decision/question/evidence
    // ids already carry a per-initiative prefix, so they stay bare and unique.
    seedAllTypes();
    const docs = await getAllDocuments(ws.engine, true);

    expect(docs.find(d => d.doc_type === "decision")!.id).toBe("DEC-PROJ-0001");
    expect(docs.find(d => d.doc_type === "question")!.id).toBe("Q-0001");
    expect(docs.find(d => d.doc_type === "evidence")!.id).toBe("EVID-0001");
  });

  it("does not namespace a per-initiative-type doc when initiative is absent", async () => {
    // context doc lacking an `initiative` field → the `fm.initiative` guard fails,
    // so the id is left bare even though the type is in PER_INITIATIVE_TYPES.
    ws.writeSource("my-initiative/context/CONTEXT-NOINIT.md", {
      doc_type: "context",
      id: "CONTEXT-NOINIT",
      title: "No initiative",
    });
    const docs = await getAllDocuments(ws.engine, true);
    expect(docs.find(d => d.title === "No initiative")!.id).toBe("CONTEXT-NOINIT");
  });
});

describe("wiki docs", () => {
  it("synthesizes id 'wiki/<relpath>' and doc_type 'wiki' when frontmatter lacks an id", async () => {
    ws.writeWiki(
      "my-initiative/naming.md",
      { title: "Naming rule", description: "How to name things", type: "Standard" },
      "# Naming",
    );
    const docs = await getAllDocuments(ws.engine, true);

    const wiki = docs.find(d => d.id === "wiki/my-initiative/naming");
    expect(wiki).toBeDefined();
    expect(wiki!.doc_type).toBe("wiki");
    expect(wiki!.title).toBe("Naming rule");
    // The summary is the page's OKF `description`, and the initiative is the page's folder.
    expect(wiki!.summary).toBe("How to name things");
    expect(wiki!.initiative).toBe("my-initiative");
  });

  it("keeps an explicit wiki id and doc_type when frontmatter already has an id", async () => {
    ws.writeWiki(
      "guides/howto.md",
      {
        id: "KEEP-THIS-ID",
        doc_type: "guide",
        title: "How to",
        summary: "s",
        category: "guide",
        intent: "execute",
        initiative: "my-initiative",
      },
      "# How",
    );
    const docs = await getAllDocuments(ws.engine, true);

    const g = docs.find(d => d.id === "KEEP-THIS-ID");
    expect(g).toBeDefined();
    expect(g!.doc_type).toBe("guide"); // NOT overridden to "wiki"
    // No synthesized "wiki/guides/howto" entry exists for this file.
    expect(docs.find(d => d.id === "wiki/guides/howto")).toBeUndefined();
  });
});

describe("caching", () => {
  it("30s cache: a new doc is invisible without forceRefresh, visible with it", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-a.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "First",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
      tags: ["topic/x"],
    });
    const first = await getAllDocuments(ws.engine); // builds & caches
    expect(first.some(d => d.id === "DEC-PROJ-0001")).toBe(true);

    // Write a second doc WITHOUT resetting caches.
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0002-b.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0002",
      title: "Second",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-02",
      tags: ["topic/x"],
    });

    const stale = await getAllDocuments(ws.engine); // within 30s → cached, no rebuild
    expect(stale.some(d => d.id === "DEC-PROJ-0002")).toBe(false);

    const fresh = await getAllDocuments(ws.engine, true); // forceRefresh bypasses cache
    expect(fresh.some(d => d.id === "DEC-PROJ-0002")).toBe(true);
  });

  it("invalidateCache(ws.engine) forces a rebuild on the next call", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-a.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "First",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
      tags: ["topic/x"],
    });
    await getAllDocuments(ws.engine); // build cache

    ws.writeSource("my-initiative/decisions/DEC-PROJ-0002-b.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0002",
      title: "Second",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-02",
      tags: ["topic/x"],
    });
    invalidateCache(ws.engine);

    const after = await getAllDocuments(ws.engine); // rebuilds because cache was dropped
    expect(after.some(d => d.id === "DEC-PROJ-0002")).toBe(true);
  });
});

describe("getDocumentById", () => {
  it("resolves an exact (bare) id match", async () => {
    seedAllTypes();
    await getAllDocuments(ws.engine, true);

    const found = await getDocumentById(ws.engine, "DEC-PROJ-0001");
    expect(found).not.toBeNull();
    expect(found!.id).toBe("DEC-PROJ-0001");
    expect(found!.doc_type).toBe("decision");
  });

  it("resolves a namespaced id both exactly and by bare suffix", async () => {
    seedAllTypes();
    await getAllDocuments(ws.engine, true);

    const exact = await getDocumentById(ws.engine, "my-initiative/CONTEXT-ARCH");
    expect(exact).not.toBeNull();
    expect(exact!.id).toBe("my-initiative/CONTEXT-ARCH");

    // Bare "CONTEXT-ARCH" matches via `d.id.endsWith("/CONTEXT-ARCH")`.
    const suffix = await getDocumentById(ws.engine, "CONTEXT-ARCH");
    expect(suffix).not.toBeNull();
    expect(suffix!.id).toBe("my-initiative/CONTEXT-ARCH");
  });

  it("returns null for an unknown id", async () => {
    seedAllTypes();
    await getAllDocuments(ws.engine, true);

    expect(await getDocumentById(ws.engine, "ZZZ-9999")).toBeNull();
  });

  it("falls back to a disk scan when the id is not in the (stale) cache", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-a.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "First",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
      tags: ["topic/x"],
    });
    await getAllDocuments(ws.engine); // build cache with only 0001

    // New doc written to a default-scan dir, cache NOT refreshed.
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0002-b.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0002",
      title: "Second",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-02",
      tags: ["topic/x"],
    });

    // getDocumentById → getAllDocuments(ws.engine) returns stale cache (no 0002) →
    // findFileById(ws.engine) scans disk and finds it.
    const found = await getDocumentById(ws.engine, "DEC-PROJ-0002");
    expect(found).not.toBeNull();
    expect(found!.id).toBe("DEC-PROJ-0002");
    expect(found!.title).toBe("Second");
  });
});
