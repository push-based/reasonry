import { describe, it, expect, afterEach } from "vitest";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { presetDir } from "../../../kernel/config/preset.js";
import { today } from "../../../kernel/utils.js";
import { scaffoldInitiative } from "../scaffold-initiative.js";
import { validateInitiativeCore } from "../../validate/initiative.js";
import { validateSourceCore } from "../../validate/source.js";

let ws: TempWorkspace;
afterEach(() => ws.cleanup());

function withTemplate(): TempWorkspace {
  const w = new TempWorkspace();
  cpSync(join(presetDir(), "templates"), join(w.root, "templates"), { recursive: true });
  return w;
}

const OPTS = { slug: "trams", name: 'Veltmark "VT" Tramways', prefix: "VT", domain: "Planning the tram network." };

describe("scaffoldInitiative", () => {
  it("previews the template's files, filled in, without writing", async () => {
    ws = withTemplate();
    const res = await scaffoldInitiative(ws.engine, OPTS);
    expect(res.executed).toBe(false);
    expect(res.files.map(f => f.path)).toEqual([
      "source/initiatives/trams/AGENTS.md",
      "source/initiatives/trams/context/charter.md",
      "source/initiatives/trams/initiative.json",
    ]);
    const charter = res.files[1].content;
    expect(charter).toContain('title: "Veltmark \\"VT\\" Tramways — Charter"');
    expect(charter).toContain('# Veltmark "VT" Tramways — Charter');
    expect(charter).toContain(`date: ${today()}`);
    expect(JSON.parse(res.files[2].content)).toEqual({
      name: 'Veltmark "VT" Tramways',
      prefix: "VT",
      domain: "Planning the tram network.",
      tags: [],
      recommends: ["summary"],
    });
    expect(existsSync(join(ws.sourceRoot, "trams"))).toBe(false);
  });

  it("creates an initiative that validates clean", async () => {
    ws = withTemplate();
    await scaffoldInitiative(ws.engine, { ...OPTS, tags: ["topic/network"], execute: true });
    expect(JSON.parse(readFileSync(join(ws.sourceRoot, "trams/initiative.json"), "utf-8")).tags).toEqual([
      "topic/network",
    ]);
    expect((await validateInitiativeCore(ws.engine)).issues).toEqual([]);
    expect((await validateSourceCore(ws.engine)).totalErrors).toBe(0);
  });

  it("refuses an existing folder, a taken prefix, a bad slug, and a workspace without the template", async () => {
    ws = withTemplate();
    ws.addInitiative("buses", { prefix: "VT" });
    await expect(scaffoldInitiative(ws.engine, { ...OPTS, slug: "buses" })).rejects.toThrow("already exists");
    await expect(scaffoldInitiative(ws.engine, OPTS)).rejects.toThrow('belongs to the initiative "buses"');
    await expect(scaffoldInitiative(ws.engine, { ...OPTS, slug: "Trams" })).rejects.toThrow("Invalid slug");
    ws.cleanup();
    ws = new TempWorkspace();
    await expect(scaffoldInitiative(ws.engine, OPTS)).rejects.toThrow("templates/initiative/");
  });
});
