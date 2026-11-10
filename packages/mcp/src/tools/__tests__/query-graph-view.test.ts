import { describe, it, expect, afterEach, vi } from "vitest";
import { TempWorkspace } from "@docs-mcp/test-utils";
import { loadGraph } from "@docs-mcp/core/features/graph/store.js";
import { queryGraph } from "@docs-mcp/core/features/graph/query.js";
import { queryGraphTool } from "../query-graph.js";
import { rebuildGraphTool } from "../rebuild-graph.js";

// The query and the widget's view each load the graph; the mock lets a test fail only the view's load.
vi.mock("@docs-mcp/core/features/graph/store.js", async importOriginal => {
  const real = await importOriginal<typeof import("@docs-mcp/core/features/graph/store.js")>();
  return { ...real, loadGraph: vi.fn<typeof real.loadGraph>(real.loadGraph) };
});

let ws: TempWorkspace;
afterEach(() => ws.cleanup());

describe("query_graph when its widget view fails", () => {
  it("answers with the text alone, not an error", async () => {
    ws = new TempWorkspace();
    await rebuildGraphTool(ws.engine).handler({});
    const real = (
      await vi.importActual<typeof import("@docs-mcp/core/features/graph/store.js")>(
        "@docs-mcp/core/features/graph/store.js",
      )
    ).loadGraph;
    vi.mocked(loadGraph)
      .mockImplementationOnce(real)
      .mockImplementationOnce(() => {
        throw new Error("the view's load fails");
      });

    const res = await queryGraphTool(ws.engine).handler({ command: "orphans" });

    expect(res.isError).toBeFalsy();
    expect(res).not.toHaveProperty("structuredContent");
    expect(res.content).toEqual([
      { type: "text", text: JSON.stringify(await queryGraph(ws.engine, "orphans", {}), null, 2) },
    ]);
  });
});
