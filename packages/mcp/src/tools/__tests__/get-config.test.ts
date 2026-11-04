import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@docs-mcp/test-utils";
import { getConfigTool } from "../get-config.js";
import { createTools, createExternalTools } from "../index.js";

let ws: TempWorkspace;
afterEach(() => ws.cleanup());

describe("get_config tool", () => {
  it("returns the configuration file's values with relative roots and the initiatives", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const res = await getConfigTool(ws.engine).handler({});
    const answer = JSON.parse(res.content[0].text);
    expect(answer.config).toEqual(JSON.parse(readFileSync(join(ws.root, "docs-mcp.config.json"), "utf-8")));
    expect(answer.initiatives).toEqual(["my-initiative"]);
    expect(answer.manifest).toBeUndefined();
  });

  it("adds the manifest of one initiative, and errors on an unknown one", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/a"] });
    const res = await getConfigTool(ws.engine).handler({ initiative: "my-initiative" });
    expect(JSON.parse(res.content[0].text).manifest).toMatchObject({ prefix: "PROJ", tags: ["topic/a"] });
    const bad = await getConfigTool(ws.engine).handler({ initiative: "nope" });
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toContain('No initiative "nope"');
  });

  it("is on both servers", () => {
    ws = new TempWorkspace();
    expect(createTools(ws.engine).map(t => t.name)).toContain("get_config");
    expect(createExternalTools(ws.engine).map(t => t.name)).toContain("get_config");
  });
});
