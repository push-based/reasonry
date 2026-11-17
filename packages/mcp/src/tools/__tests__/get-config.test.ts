import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { getConfigTool } from "../get-config.js";
import { getActivationTool } from "../get-activation.js";
import { createTools, createReaderTools } from "../index.js";

let ws: TempWorkspace;
afterEach(() => ws.cleanup());

describe("get_config tool", () => {
  it("returns the configuration file's values with relative roots and the initiatives", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const res = await getConfigTool(ws.engine).handler({});
    const answer = JSON.parse(res.content[0].text);
    expect(answer.config).toEqual(JSON.parse(readFileSync(join(ws.root, "wikiphant.config.json"), "utf-8")));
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
    expect(createReaderTools(ws.engine).map(t => t.name)).toContain("get_config");
  });
});

describe("get_activation tool", () => {
  it("gives KB-01 with the domain of each named initiative and the pointer to corpus-navigation", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("trams", { prefix: "VT", domain: "Planning the tram network." });
    ws.addInitiative("buses", { prefix: "BS", domain: "Running the bus fleet." });
    const one = (await getActivationTool(ws.engine).handler({ initiatives: ["trams"] })).content[0].text;
    expect(one).toContain("- `trams`: Planning the tram network.");
    expect(one).not.toContain("buses");
    expect(one).toContain("`corpus-navigation`");
    const all = (await getActivationTool(ws.engine).handler({})).content[0].text;
    expect(all).toContain("- `buses`: Running the bus fleet.");
    const bad = await getActivationTool(ws.engine).handler({ initiatives: ["nope"] });
    expect(bad.isError).toBe(true);
  });

  it("is on the Reader server only", () => {
    ws = new TempWorkspace();
    expect(createReaderTools(ws.engine).map(t => t.name)).toContain("get_activation");
    expect(createTools(ws.engine).map(t => t.name)).not.toContain("get_activation");
  });
});
