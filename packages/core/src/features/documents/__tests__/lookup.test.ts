import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { lookupCore } from "../lookup.js";
import { TempWorkspace } from "@docs-mcp/test-utils";

// lookupCore resolves by EXACT frontmatter `id` (it does not namespace or
// suffix-match the way getDocumentById does). These tests assert that exact-match
// behavior across the default scan dirs (decisions/proposals/evidence + reports +
// context/plan).

/** Populate a standard fixture across several scanned directories. */
function populate(ws: TempWorkspace): void {
  ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/x", "kind/decision"] });
  ws.addInitiative("other-initiative", { adr_prefix: "ADR-OPS" });

  // Full ADR (decisions/).
  ws.writeSource(
    "my-initiative/decisions/accepted/ADR-PROJ-0001-x.md",
    {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "First decision",
      summary: "Chooses X over Y.",
      status: "accepted",
      initiative: "my-initiative",
      tags: ["topic/x", "kind/decision"],
      date: "2026-01-01",
    },
    "# First decision\nbody",
  );
  // RFC (proposals/).
  ws.writeSource(
    "my-initiative/proposals/RFC-0001-y.md",
    {
      doc_type: "rfc",
      id: "RFC-0001",
      title: "A proposal",
      summary: "Open question.",
      status: "proposed",
      initiative: "my-initiative",
    },
    "# Proposal\nbody",
  );
  // Report (source/reports/).
  ws.writeReport(
    "RPT-0001-audit.md",
    {
      doc_type: "report",
      id: "RPT-0001",
      title: "Drift audit",
      summary: "Found drift.",
      status: "open",
      initiative: "my-initiative",
    },
    "# Audit\nbody",
  );
  // Context doc with a literally namespaced id (context/ is scanned).
  ws.writeSource(
    "my-initiative/context/CONTEXT-GLOSSARY.md",
    {
      doc_type: "context",
      id: "my-initiative/CONTEXT-GLOSSARY",
      title: "Glossary",
      summary: "Terms.",
      status: "active",
      initiative: "my-initiative",
    },
    "# Glossary\nbody",
  );
  // Minimal doc: only doc_type + id, to exercise the default fallbacks.
  ws.writeSource("my-initiative/decisions/draft/MIN-0001.md", { doc_type: "adr", id: "MIN-0001" }, "# Minimal");
  // Same id in two initiatives → duplicate index entries.
  ws.writeSource(
    "my-initiative/decisions/accepted/DUP-0001-a.md",
    { doc_type: "adr", id: "DUP-0001", title: "Dup A", status: "accepted", initiative: "my-initiative" },
    "# A",
  );
  ws.writeSource(
    "other-initiative/decisions/accepted/DUP-0001-b.md",
    { doc_type: "adr", id: "DUP-0001", title: "Dup B", status: "accepted", initiative: "other-initiative" },
    "# B",
  );
  ws.reset();
}

describe("lookupCore", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = new TempWorkspace();
    populate(ws);
  });

  afterEach(() => ws.cleanup());

  it("resolves a known ADR id to its full doc info", async () => {
    const { found, notFound } = await lookupCore(ws.engine, ["ADR-PROJ-0001"]);
    expect(notFound).toEqual([]);
    expect(found).toHaveLength(1);
    const d = found[0];
    expect(d.id).toBe("ADR-PROJ-0001");
    expect(d.title).toBe("First decision");
    expect(d.summary).toBe("Chooses X over Y.");
    expect(d.status).toBe("accepted");
    expect(d.doc_type).toBe("adr");
    expect(d.initiative).toBe("my-initiative");
    expect(d.tags).toEqual(["topic/x", "kind/decision"]);
    expect(d.file).toContain("ADR-PROJ-0001-x.md");
  });

  it("resolves ids that live in proposals/ and reports/ (multiple scan dirs)", async () => {
    const rfc = await lookupCore(ws.engine, ["RFC-0001"]);
    expect(rfc.notFound).toEqual([]);
    expect(rfc.found[0].doc_type).toBe("rfc");

    const rpt = await lookupCore(ws.engine, ["RPT-0001"]);
    expect(rpt.notFound).toEqual([]);
    expect(rpt.found[0].doc_type).toBe("report");
    expect(rpt.found[0].title).toBe("Drift audit");
  });

  it("reports an unknown id as notFound", async () => {
    const { found, notFound } = await lookupCore(ws.engine, ["ADR-PROJ-9999"]);
    expect(found).toEqual([]);
    expect(notFound).toEqual(["ADR-PROJ-9999"]);
  });

  it("splits a mix of ids into found and notFound, preserving input order", async () => {
    const { found, notFound } = await lookupCore(ws.engine, ["ADR-PROJ-0001", "NOPE-1", "RFC-0001", "NOPE-2"]);
    expect(found.map(d => d.id)).toEqual(["ADR-PROJ-0001", "RFC-0001"]);
    expect(notFound).toEqual(["NOPE-1", "NOPE-2"]);
  });

  it("matches a namespaced id exactly and does not resolve its bare form", async () => {
    const hit = await lookupCore(ws.engine, ["my-initiative/CONTEXT-GLOSSARY"]);
    expect(hit.found).toHaveLength(1);
    expect(hit.found[0].doc_type).toBe("context");
    expect(hit.found[0].title).toBe("Glossary");

    // The bare id is NOT resolved — lookupCore is exact-match only.
    const miss = await lookupCore(ws.engine, ["CONTEXT-GLOSSARY"]);
    expect(miss.found).toEqual([]);
    expect(miss.notFound).toEqual(["CONTEXT-GLOSSARY"]);
  });

  it("applies fallback defaults for missing optional frontmatter fields", async () => {
    const { found } = await lookupCore(ws.engine, ["MIN-0001"]);
    expect(found).toHaveLength(1);
    const d = found[0];
    expect(d.title).toBe("(no title)");
    expect(d.summary).toBe("");
    expect(d.status).toBe("unknown");
    expect(d.initiative).toBe("unknown");
    expect(d.tags).toEqual([]);
    expect(d.doc_type).toBe("adr");
  });

  it("returns all matches when the same id exists in multiple files", async () => {
    const { found, notFound } = await lookupCore(ws.engine, ["DUP-0001"]);
    expect(notFound).toEqual([]);
    expect(found).toHaveLength(2);
    expect(found.map(d => d.initiative).sort()).toEqual(["my-initiative", "other-initiative"]);
  });
});

describe("lookupCore with no documents", () => {
  let ws: TempWorkspace;

  beforeEach(() => {
    ws = new TempWorkspace();
  });

  afterEach(() => ws.cleanup());

  it("returns every requested id as notFound when the workspace is empty", async () => {
    const { found, notFound } = await lookupCore(ws.engine, ["ADR-PROJ-0001", "RFC-0001"]);
    expect(found).toEqual([]);
    expect(notFound).toEqual(["ADR-PROJ-0001", "RFC-0001"]);
  });
});
