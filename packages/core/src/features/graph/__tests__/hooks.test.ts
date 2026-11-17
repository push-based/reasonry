/**
 * Instance data in the graph build: graph.json is a strict superset of
 * itself without hooks, `ext` is present only where there is something to carry,
 * rebuilds are byte-stable, freshness tracks attachments and the hook module, and a
 * broken module refuses the build.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { loadHookRegistry } from "@push-based/wikiphant-host/hooks-loader.js";
import { buildGraphCore, rebuildGraph } from "../build.js";
import { checkStatus, loadGraph } from "../store.js";
import type { GraphFile } from "../../../kernel/types.js";

const INIT = "alpha";
let ws: TempWorkspace;
let n = 0;
const uniq = () => `hooks-${Date.now()}-${n++}.mjs`;

const MODULE = `export default { evidence: { parse: (body, fm) => ({ zeta: fm.id, alpha: typeof body === "string" ? 1 : 0 }) } };`;

function seed(withHooks: boolean): string {
  const file = uniq();
  const dir = ws.addInitiative(INIT, { tags: ["topic/x"], ...(withHooks ? { hooks: file } : {}) });
  if (withHooks) ws.writeRaw(join(dir, file), MODULE);
  ws.writeRaw(join(dir, "attachments", "a.json"), '{"kind":"parcel","n":1}');
  ws.writeRaw(join(dir, "attachments", "scan.pdf"), "%PDF-1.4 stub");
  ws.writeRaw(join(dir, "attachments", "lazy.json"), '{"big":"export"}');
  ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001.md`, {
    doc_type: "decision",
    id: "DEC-PROJ-0001",
    title: "A",
    status: "accepted",
    initiative: INIT,
    date: "2026-09-07",
    tags: ["topic/x"],
  });
  ws.writeSource(`${INIT}/evidence/EVID-PROJ-0001.md`, {
    doc_type: "evidence",
    id: "EVID-PROJ-0001",
    title: "E",
    status: "draft",
    initiative: INIT,
    date: "2026-09-07",
    tags: ["topic/x"],
    links: ["DEC-PROJ-0001"],
    attachments: [
      "../attachments/a.json",
      { path: "../attachments/scan.pdf", name: "Scan" },
      { path: "../attachments/lazy.json", load: "lazy" },
      { url: "https://example.com/spec.pdf", key: "spec" },
    ],
  });
  ws.writeSource(`${INIT}/evidence/EVID-PROJ-0002.md`, {
    doc_type: "evidence",
    id: "EVID-PROJ-0002",
    title: "E2",
    status: "draft",
    initiative: INIT,
    date: "2026-09-07",
    tags: ["topic/x"],
  });
  ws.writeWiki(
    "guides/one.md",
    { title: "One", category: "guides", intent: "explain", sources: [{ id: "DEC-PROJ-0001", resource: "x" }] },
    "# One",
  );
  return dir;
}

const registry = () => loadHookRegistry(ws.engine);
const stripVolatile = (g: GraphFile) => ({ ...g, meta: { ...g.meta, built_at: "", source_hash: "" } });

beforeEach(() => {
  ws = new TempWorkspace();
});
afterEach(() => ws.cleanup());

describe("graph.json with hooks", () => {
  it("is a strict superset: engine keys, edges, and meta are unchanged; only ext is added", async () => {
    seed(true);
    const withHooks = await buildGraphCore(ws.engine, { hooks: await registry() });
    const without = await buildGraphCore(ws.engine);
    expect(Object.keys(withHooks.nodes).sort()).toEqual(Object.keys(without.nodes).sort());
    const engineKeys = (node: GraphFile["nodes"][string]) => {
      const { ext, ...rest } = node;
      void ext;
      return rest;
    };
    for (const [id, node] of Object.entries(withHooks.nodes)) {
      expect(engineKeys(node), id).toEqual(engineKeys(without.nodes[id]));
    }
    expect(withHooks.edges).toEqual(without.edges);
    expect(stripVolatile(withHooks).meta).toEqual(stripVolatile(without).meta);
  });

  it("carries ext.parsed and ext.attachments only where there is something to carry", async () => {
    const dir = seed(true);
    const rel = (f: string) => ws.engine.relativePath(join(dir, "attachments", f));
    const attachments = {
      "a.json": {
        kind: "file",
        path: rel("a.json"),
        media_type: "application/json",
        bytes: 23,
        load: "eager",
        data: { kind: "parcel", n: 1 },
      },
      "scan.pdf": {
        kind: "file",
        path: rel("scan.pdf"),
        name: "Scan",
        media_type: "application/pdf",
        bytes: 13,
        load: "lazy",
      },
      "lazy.json": { kind: "file", path: rel("lazy.json"), media_type: "application/json", bytes: 16, load: "lazy" },
      spec: { kind: "url", url: "https://example.com/spec.pdf", media_type: "application/pdf", load: "lazy" },
    };
    const g = await buildGraphCore(ws.engine, { hooks: await registry() });
    expect(g.nodes["EVID-PROJ-0001"].ext).toStrictEqual({ parsed: { alpha: 1, zeta: "EVID-PROJ-0001" }, attachments });
    // Records serialize with a fixed key order, so graph.json is byte-stable.
    expect(JSON.stringify(g.nodes["EVID-PROJ-0001"].ext!.attachments!["scan.pdf"])).toBe(
      `{"kind":"file","path":"${rel("scan.pdf")}","name":"Scan","media_type":"application/pdf","bytes":13,"load":"lazy"}`,
    );
    expect(g.nodes["EVID-PROJ-0002"].ext).toEqual({ parsed: { alpha: 1, zeta: "EVID-PROJ-0002" } });
    expect("ext" in g.nodes["DEC-PROJ-0001"]).toBe(false);
    expect("ext" in g.nodes["wiki/guides/one"]).toBe(false);
    // Without hooks the attachments still ride along, and key order puts ext last.
    const plain = await buildGraphCore(ws.engine);
    expect(plain.nodes["EVID-PROJ-0001"].ext).toStrictEqual({ attachments });
    expect(Object.keys(plain.nodes["EVID-PROJ-0001"]).at(-1)).toBe("ext");
    expect("ext" in plain.nodes["EVID-PROJ-0002"]).toBe(false);
  });

  it("writes byte-identical graph.json across rebuilds of the same input, built_at included", async () => {
    seed(true);
    const hooks = await registry();
    await rebuildGraph(ws.engine, { hooks });
    const first = readFileSync(join(ws.root, "graph.json"), "utf-8");
    await new Promise<void>(r => {
      setTimeout(r, 5);
    });
    await rebuildGraph(ws.engine, { hooks });
    const second = readFileSync(join(ws.root, "graph.json"), "utf-8");
    // A rebuild that changes nothing keeps the file as it was, build time included, so a
    // tracked graph.json shows a diff exactly when the corpus changed.
    expect(second).toBe(first);
  });

  it("stays fresh after a hooked build and goes stale when an attachment or the module changes", async () => {
    const dir = seed(true);
    const hooks = await registry();
    await rebuildGraph(ws.engine, { hooks });
    const graphPath = join(ws.root, "graph.json");
    const meta = loadGraph(graphPath).meta;
    expect(await checkStatus(ws.engine, graphPath, meta)).toEqual({ fresh: true, changed: [] });

    // Every local attachment, embedded or linked, is fingerprinted; a URL is not a file.
    const keys = Object.keys(meta.fingerprint!);
    for (const f of ["a.json", "scan.pdf", "lazy.json"])
      expect(keys).toContain(ws.engine.relativePath(join(dir, "attachments", f)));
    expect(keys.some(k => k.startsWith("http"))).toBe(false);

    const attachment = join(dir, "attachments", "a.json");
    writeFileSync(attachment, '{"kind":"parcel","n":2}');
    const stale = await checkStatus(ws.engine, graphPath, meta);
    expect(stale.fresh).toBe(false);
    expect(stale.changed).toEqual([ws.engine.relativePath(attachment)]);

    await rebuildGraph(ws.engine, { hooks });
    const linked = join(dir, "attachments", "scan.pdf");
    writeFileSync(linked, "%PDF-1.4 edited");
    const staleLink = await checkStatus(ws.engine, graphPath, loadGraph(graphPath).meta);
    expect(staleLink.fresh).toBe(false);
    expect(staleLink.changed).toEqual([ws.engine.relativePath(linked)]);

    await rebuildGraph(ws.engine, { hooks });
    const meta2 = loadGraph(graphPath).meta;
    const modulePath = hooks.get(INIT)!.modulePath!;
    writeFileSync(modulePath, `${MODULE}\n// edited\n`);
    const stale2 = await checkStatus(ws.engine, graphPath, meta2);
    expect(stale2.fresh).toBe(false);
    // The changed list is exact: content hashes, not clocks, decide it.
    expect(stale2.changed).toEqual([ws.engine.relativePath(modulePath)]);
  });

  it("refuses to build while a hook module is broken, and on an attachment error", async () => {
    ws.addInitiative(INIT, { tags: ["topic/x"], hooks: "missing.mjs" });
    await expect(buildGraphCore(ws.engine, { hooks: await registry() })).rejects.toThrow(
      /Cannot build graph.json while a hook module is broken — alpha: hooks module not found/,
    );

    const ws2 = ws;
    ws2.addInitiative("beta", { tags: ["topic/x"] });
    ws2.writeSource("beta/evidence/EVID-PROJ-0009.md", {
      doc_type: "evidence",
      id: "EVID-PROJ-0009",
      title: "E",
      status: "draft",
      initiative: "beta",
      date: "2026-09-07",
      tags: ["topic/x"],
      attachments: ["../attachments/nope.json"],
    });
    await expect(buildGraphCore(ws.engine)).rejects.toThrow(
      /EVID-PROJ-0009\.md: attachment "\.\.\/attachments\/nope\.json": file not found/,
    );

    const beta = join(ws.engine.sourceRoot, "beta");
    ws.writeRaw(join(beta, "attachments", "scan.pdf"), "%PDF-1.4 stub");
    ws.writeSource("beta/evidence/EVID-PROJ-0009.md", {
      doc_type: "evidence",
      id: "EVID-PROJ-0009",
      title: "E",
      status: "draft",
      initiative: "beta",
      date: "2026-09-07",
      tags: ["topic/x"],
      attachments: [{ path: "../attachments/scan.pdf", load: "eager" }, { url: "https://example.com/x" }],
    });
    await expect(buildGraphCore(ws.engine)).rejects.toThrow(
      /attachment "\.\.\/attachments\/scan\.pdf": no loader for application\/pdf; attachment "https:\/\/example\.com\/x": url entries need a key/,
    );
  });
});
