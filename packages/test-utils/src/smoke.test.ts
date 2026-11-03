import { describe, it, expect, afterEach } from "vitest";
import { TempWorkspace } from "./workspace.js";
import { getAllDocuments, getDocumentById } from "@docs-mcp/core/features/documents/store.js";

let ws: TempWorkspace;
afterEach(() => ws?.cleanup());

describe("TempWorkspace helper (smoke)", () => {
  it("points config roots into the temp workspace", () => {
    ws = new TempWorkspace();
    expect(ws.engine.sourceRoot).toBe(ws.sourceRoot);
    expect(ws.engine.wikiRoot()).toBe(ws.wikiRoot);
  });

  it("exposes an added initiative manifest through the engine", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/x"], recommends: ["summary"] });
    const cfg = ws.engine.manifestConfig("my-initiative");
    expect(cfg?.adr_prefix).toBe("ADR-PROJ");
    expect(cfg?.tags).toContain("topic/x");
    expect(cfg?.recommends).toContain("summary");
  });

  it("makes written source docs discoverable by the document store", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0001-first.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0001",
        title: "First",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        links: [],
      },
      "# Body",
    );
    const all = await getAllDocuments(ws.engine, true);
    // ADRs are per-initiative → stored id is namespaced (my-initiative/ADR-PROJ-0001).
    expect(all.some(d => d.id.endsWith("ADR-PROJ-0001"))).toBe(true);
    const found = await getDocumentById(ws.engine, "ADR-PROJ-0001");
    expect(found?.title).toBe("First");
  });
});
