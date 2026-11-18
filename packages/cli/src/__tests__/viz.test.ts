// Tests for `wikiphant viz`: the page data and the /files/ gate. Both are pure over an
// engine or an allow-set, so neither binds a port. The workspace is not a git work tree,
// so dates fall back to the filesystem and the git-visible set is passed in by hand.

import { describe, it, expect, afterEach } from "vitest";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace, presetConfig } from "@push-based/wikiphant-test-utils";
import { buildVizData, servablePath } from "../commands/viz.js";

let ws: TempWorkspace;
afterEach(() => ws?.cleanup());

describe("buildVizData", () => {
  it("takes types, per-type statuses, and retired statuses from the type blocks, not from the pages", async () => {
    ws = new TempWorkspace();
    const preset = presetConfig();
    writeFileSync(
      join(ws.root, "wikiphant.config.json"),
      JSON.stringify({
        ...preset,
        types: {
          decision: {
            ...preset.types.decision,
            statuses: [
              { name: "draft", live: true },
              { name: "accepted", live: true },
              { name: "superseded", live: false },
            ],
          },
          question: {
            ...preset.types.question,
            statuses: [
              { name: "open", live: true },
              { name: "superseded", live: false },
            ],
          },
          evidence: preset.types.evidence,
          report: preset.types.report,
        },
      }),
    );
    ws.reloadConfig();
    ws.addInitiative("example");
    ws.writeSource("example/decisions/DEC-PROJ-0001-a.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "A",
      status: "draft",
      initiative: "example",
      owners: ["platform-team"],
    });

    const data = await buildVizData(ws.engine);
    expect(data.types).toEqual(["decision", "question", "evidence", "report"]);
    expect(data.statusesByType.decision).toEqual(["draft", "accepted", "superseded"]);
    expect(data.statusesByType.question).toEqual(["open", "superseded"]);
    expect(data.statuses.slice(0, 4)).toEqual(["draft", "accepted", "superseded", "open"]);
    expect(data.retiredByType.decision).toEqual(["superseded"]);
    expect(data.retiredByType.report).toEqual(["resolved"]);
    const node = data.nodes.find(n => n.id === "DEC-PROJ-0001");
    expect(node?.owners).toEqual(["platform-team"]);
    expect(node?.modified).toBeTruthy();
  });

  it("drops a document git would not commit, and every edge that touches it", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("example");
    const fm = { doc_type: "decision", status: "accepted", initiative: "example" };
    ws.writeSource("example/decisions/DEC-PROJ-0001-a.md", {
      ...fm,
      id: "DEC-PROJ-0001",
      title: "Shown",
      links: ["DEC-PROJ-0002"],
    });
    ws.writeSource("example/decisions/DEC-PROJ-0002-b.md", { ...fm, id: "DEC-PROJ-0002", title: "Private" });

    const data = await buildVizData(ws.engine, {
      visible: new Set(["source/initiatives/example/decisions/DEC-PROJ-0001-a.md"]),
    });
    expect(data.nodes.map(n => n.id)).toEqual(["DEC-PROJ-0001"]);
    expect(data.edges).toEqual([]);
  });
});

describe("servablePath", () => {
  const allowed = new Set(["source/initiatives/example/decisions/DEC-PROJ-0001-a.md", "package.json"]);

  it("serves a git-visible file and refuses everything else", () => {
    expect(servablePath("/source/initiatives/example/decisions/DEC-PROJ-0001-a.md", allowed)).toBe(
      "source/initiatives/example/decisions/DEC-PROJ-0001-a.md",
    );
    expect(servablePath("/package.json?ts=1", allowed)).toBe("package.json");
    expect(servablePath("/.git/config", allowed)).toBeNull();
    expect(servablePath("/graph.json", allowed)).toBeNull();
  });

  it("rejects traversal in raw and encoded forms", () => {
    expect(servablePath("/source/../package.json", allowed)).toBeNull();
    expect(servablePath("/source/%2e%2e/package.json", allowed)).toBeNull();
    expect(servablePath("/./package.json", allowed)).toBeNull();
    expect(servablePath("/%00", allowed)).toBeNull();
    expect(servablePath("/%zz", allowed)).toBeNull();
  });
});
