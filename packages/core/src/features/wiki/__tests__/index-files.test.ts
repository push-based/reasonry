import { describe, it, expect, afterEach } from "vitest";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { staleWikiIndexes, writeWikiIndexes } from "../index-files.js";

let ws: TempWorkspace;
afterEach(() => ws.cleanup());

const read = (...rel: string[]) => readFileSync(join(ws.wikiRoot, ...rel), "utf-8");
const page = (title: string, type: string, description?: string) => ({ title, type, description });

describe("writeWikiIndexes", () => {
  it("lists each folder's pages by type and its subfolders, in the form OKF v0.3 gives", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("depots", { name: "Depots", domain: "Where the fleet\ncharges and sleeps." });
    ws.writeRaw(join(ws.wikiRoot, "index.md"), '---\nokf_version: "0.3"\ntitle: Ours\n---\n\n# Old\n\n* stale\n');
    ws.writeWiki("depots/overview.md", page("Overview", "Overview", "Where the depots stand."));
    ws.writeWiki("depots/siting.md", page("Siting", "Standard", "Where a depot\n  may go."));
    ws.writeWiki("depots/bay count.md", page("Bay count", "Standard"));
    ws.writeWiki("depots/charging/night.md", page("Night charging", "Playbook", "How to charge overnight."));
    // No type: not a concept, so no index lists it.
    ws.writeWiki("depots/notes.md", { title: "Notes" });

    expect(await writeWikiIndexes(ws.engine)).toBe(3);

    // The root keeps its frontmatter, and names an initiative from its manifest.
    expect(read("index.md")).toBe(
      '---\nokf_version: "0.3"\ntitle: Ours\n---\n\n# Initiatives\n\n* [Depots](depots/) - Where the fleet charges and sleeps.\n',
    );
    // Below the root there is no frontmatter.
    expect(read("depots", "index.md")).toBe(
      [
        "# Overview\n\n* [Overview](overview.md) - Where the depots stand.\n",
        "# Standard\n\n* [Bay count](bay%20count.md)\n* [Siting](siting.md) - Where a depot may go.\n",
        "# Folders\n\n* [charging](charging/)\n",
      ].join("\n"),
    );
    expect(read("depots", "charging", "index.md")).toBe(
      "# Playbook\n\n* [Night charging](night.md) - How to charge overnight.\n",
    );
    expect(await staleWikiIndexes(ws.engine)).toEqual([]);
  });

  it("removes the index of a folder that lost its pages, and empties the root's list", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("depots");
    const path = ws.writeWiki("depots/siting.md", page("Siting", "Standard"));
    await writeWikiIndexes(ws.engine);
    rmSync(path);

    expect(await writeWikiIndexes(ws.engine)).toBe(2);
    expect(existsSync(join(ws.wikiRoot, "depots", "index.md"))).toBe(false);
    expect(read("index.md")).toBe('---\nokf_version: "0.3"\n---\n');
  });
});
