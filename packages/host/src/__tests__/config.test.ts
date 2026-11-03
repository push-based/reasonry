import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discoverConfig, parseConfigFlag, readPackageInfo } from "../config.js";
import { createEngineFromDir } from "../engine.js";
import { resolveConfig } from "@docs-mcp/core/kernel/config/resolve.js";
import { DocumentsSchema } from "@docs-mcp/core/kernel/config/schema.js";

// Discovery takes its inputs as values (a directory, an optional explicit path), so
// every case is a pure function of a temp dir: no chdir, no argv, no reset.

let tempDirs: string[] = [];
function makeDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "mcp-cfg-")));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const d of tempDirs) rmSync(d, { recursive: true, force: true });
  tempDirs = [];
});

describe("discoverConfig + resolveConfig", () => {
  it("returns schema defaults (roots resolved to the root) when no config file exists", () => {
    const dir = makeDir();
    expect(discoverConfig({ cwd: dir })).toEqual({ fileConfig: {}, path: null });
    const cfg = resolveConfig(dir, {});
    expect(cfg.roots.source).toBe(join(dir, "source/initiatives"));
    expect(cfg.roots.wiki).toBe(join(dir, "wiki"));
    expect(cfg.documents).toEqual(DocumentsSchema.parse({}));
    expect(cfg.search.minScore).toBe(0.15);
    expect(cfg.search.encoder).toBe("LatinBalance");
    expect(cfg.search.statusPenalties.archived).toBe(0.1);
    // Key order is part of the docs://config resource's bytes.
    expect(Object.keys(cfg)).toEqual(["roots", "documents", "search", "templates"]);
  });

  it("discovers docs-mcp.config.json and overrides defaults, keeping per-field defaults", () => {
    const dir = makeDir();
    writeFileSync(
      join(dir, "docs-mcp.config.json"),
      JSON.stringify({
        roots: { source: "custom/src", wiki: "custom/wiki" },
        documents: { types: ["adr", "rfc"] },
      }),
    );
    const found = discoverConfig({ cwd: dir });
    expect(found.path).toBe(join(dir, "docs-mcp.config.json"));
    const cfg = resolveConfig(dir, found.fileConfig);
    expect(cfg.roots.source).toBe(join(dir, "custom/src"));
    expect(cfg.roots.wiki).toBe(join(dir, "custom/wiki"));
    expect(cfg.documents.types).toEqual(["adr", "rfc"]);
    expect(cfg.documents.validStatuses).toEqual(DocumentsSchema.parse({}).validStatuses);
  });

  it("honors an explicit config path, resolved against the root, and ignores the root's own file", () => {
    const explicitDir = makeDir();
    const cfgPath = join(explicitDir, "explicit.json");
    writeFileSync(cfgPath, JSON.stringify({ roots: { source: "explicit/src", wiki: "explicit/wiki" } }));
    const cwdDir = makeDir();
    writeFileSync(
      join(cwdDir, "docs-mcp.config.json"),
      JSON.stringify({ roots: { source: "ignored/src", wiki: "ignored/wiki" } }),
    );

    const engine = createEngineFromDir(cwdDir, { configPath: cfgPath });
    // Content comes from the explicit file, but roots still resolve against the root.
    expect(engine.config.roots.source).toBe(join(cwdDir, "explicit/src"));
    expect(engine.config.roots.wiki).toBe(join(cwdDir, "explicit/wiki"));
    expect(engine.root).toBe(cwdDir);
  });

  it("throws when the explicit config path does not exist", () => {
    const dir = makeDir();
    expect(() => discoverConfig({ cwd: dir, configPath: join(dir, "nope.json") })).toThrow(/Config file not found/);
  });

  it("falls back to .docs-mcp.json, prefers docs-mcp.config.json, and swallows a malformed discovered file", () => {
    const dot = makeDir();
    writeFileSync(join(dot, ".docs-mcp.json"), JSON.stringify({ roots: { source: "dot/src", wiki: "dot/wiki" } }));
    expect(resolveConfig(dot, discoverConfig({ cwd: dot }).fileConfig).roots.source).toBe(join(dot, "dot/src"));

    const both = makeDir();
    writeFileSync(join(both, "docs-mcp.config.json"), JSON.stringify({ roots: { source: "primary/src", wiki: "w" } }));
    writeFileSync(join(both, ".docs-mcp.json"), JSON.stringify({ roots: { source: "fallback/src", wiki: "w" } }));
    expect(resolveConfig(both, discoverConfig({ cwd: both }).fileConfig).roots.source).toBe(join(both, "primary/src"));

    const bad = makeDir();
    writeFileSync(join(bad, "docs-mcp.config.json"), "{ not valid json");
    expect(discoverConfig({ cwd: bad })).toEqual({ fileConfig: {}, path: null });
  });

  it("an engine snapshots its config at creation; a rewritten file needs a new engine", () => {
    const dir = makeDir();
    writeFileSync(join(dir, "docs-mcp.config.json"), JSON.stringify({ roots: { source: "first/src", wiki: "w" } }));
    const a = createEngineFromDir(dir);
    expect(a.config).toBe(a.config);
    writeFileSync(join(dir, "docs-mcp.config.json"), JSON.stringify({ roots: { source: "second/src", wiki: "w" } }));
    expect(a.config.roots.source).toBe(join(dir, "first/src"));
    expect(createEngineFromDir(dir).config.roots.source).toBe(join(dir, "second/src"));
  });

  it("keeps absolute roots as they are", () => {
    const dir = makeDir();
    const cfg = resolveConfig(dir, { roots: { source: "/abs/src", wiki: "/abs/wiki" } });
    expect(cfg.roots).toEqual({ source: "/abs/src", wiki: "/abs/wiki" });
  });
});

describe("parseConfigFlag", () => {
  it("reads --config=<path> and ignores everything else", () => {
    expect(parseConfigFlag(["--config=/x/y.json"])).toBe("/x/y.json");
    expect(parseConfigFlag(["--config", "/x/y.json"])).toBe("/x/y.json");
    expect(parseConfigFlag(["--unknown", "positional"])).toBeUndefined();
    expect(parseConfigFlag([])).toBeUndefined();
  });
});

describe("readPackageInfo", () => {
  it("reads name and version, with defaults for a missing file or missing fields", () => {
    const dir = makeDir();
    expect(readPackageInfo(dir)).toEqual({ name: "docs-mcp", version: "0.0.0" });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ description: "no name or version here" }));
    expect(readPackageInfo(dir)).toEqual({ name: "docs-mcp", version: "0.0.0" });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "my-pkg", version: "9.9.9" }));
    expect(readPackageInfo(dir)).toEqual({ name: "my-pkg", version: "9.9.9" });
  });
});
