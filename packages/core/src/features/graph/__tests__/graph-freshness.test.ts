import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { buildGraphCore } from "../build.js";
import { graphCore } from "../query.js";

// Regression for M10: query_graph(status) must report fresh immediately after a
// build. Previously buildGraphCore hashed ABSOLUTE file paths (via getSourceScanDirs)
// while checkStatus hashed RELATIVE paths (from meta.scanned_dirs), so the hashes
// never matched and status was permanently { fresh: false, changedFiles: [] }.
describe("graph freshness (status)", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "Alpha",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
    });
  });
  afterAll(() => ws.cleanup());

  it("reports fresh:true immediately after a real build", async () => {
    const graphPath = join(ws.root, "graph.json");
    const graph = await buildGraphCore(ws.engine);
    writeFileSync(graphPath, JSON.stringify(graph));
    const status = await graphCore(ws.engine, "status", { graphPath });
    expect(status).toMatchObject({ command: "status", fresh: true, changedFiles: [] });
  });

  it("reports a document in an initiative that was added after the build", async () => {
    const graphPath = join(ws.root, "graph.json");
    writeFileSync(graphPath, JSON.stringify(await buildGraphCore(ws.engine)));
    ws.addInitiative("second", { prefix: "SEC" });
    const path = ws.writeSource("second/decisions/DEC-SEC-0001.md", {
      doc_type: "decision",
      id: "DEC-SEC-0001",
      title: "Beta",
      status: "accepted",
      initiative: "second",
      date: "2026-01-02",
    });
    ws.reset();
    const status = await graphCore(ws.engine, "status", { graphPath });
    expect(status).toMatchObject({ fresh: false, changedFiles: [ws.engine.relativePath(path)] });
  });
});
