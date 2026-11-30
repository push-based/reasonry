import { describe, it, expect, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discoverConfig, findWorkspaceDir, parseConfigFlag, readPackageInfo } from "../config.js";
import { createEngineFromDir } from "../engine.js";
import { ConfigError, resolveConfig } from "@push-based/reasonry-core/kernel/config/resolve.js";
import { presetConfig } from "@push-based/reasonry-test-utils";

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

/** The preset's configuration with some fields replaced: the smallest valid file. */
function config(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...presetConfig(), ...overrides };
}

describe("discoverConfig + resolveConfig", () => {
  it("refuses a workspace without a config file", () => {
    const dir = makeDir();
    expect(() => discoverConfig({ cwd: dir })).toThrow(ConfigError);
    expect(() => discoverConfig({ cwd: dir })).toThrow(/No reasonry\.config\.json/);
  });

  it("refuses a discovered file that is not valid JSON, naming the file", () => {
    const dir = makeDir();
    writeFileSync(join(dir, "reasonry.config.json"), "{ not valid json");
    expect(() => discoverConfig({ cwd: dir })).toThrow(/reasonry\.config\.json: not valid JSON/);
  });

  it("resolves roots against the root and keeps the file's key order", () => {
    const dir = makeDir();
    writeFileSync(join(dir, "reasonry.config.json"), JSON.stringify(config()));
    const found = discoverConfig({ cwd: dir });
    expect(found.path).toBe(join(dir, "reasonry.config.json"));
    const cfg = resolveConfig(dir, found.fileConfig);
    expect(cfg.roots.source).toBe(join(dir, "source/initiatives"));
    expect(cfg.roots.wiki).toBe(join(dir, "wiki"));
    // Resolving keeps the file's key order.
    expect(Object.keys(cfg)).toEqual(Object.keys(presetConfig()));
  });

  it("refuses a missing field, naming the field", () => {
    const dir = makeDir();
    const { search: _search, ...withoutSearch } = config();
    expect(() => resolveConfig(dir, withoutSearch, "ws.json")).toThrow(/ws\.json is invalid:\n {2}search:/);
    const partial = config({ roots: { source: "src" } });
    expect(() => resolveConfig(dir, partial)).toThrow(/roots\.wiki:/);
  });

  it("refuses an unknown field, naming the field", () => {
    const dir = makeDir();
    expect(() => resolveConfig(dir, config({ extra: true }))).toThrow(/extra: Unrecognized key/);
    const search = { ...presetConfig().search, tokenise: "forward" };
    expect(() => resolveConfig(dir, config({ search }))).toThrow(/search\.tokenise: Unrecognized key/);
  });

  it("requires the status names the engine acts on: superseded for documents, resolved for reports", () => {
    const dir = makeDir();
    const types = presetConfig().types as Record<string, { statuses: { name: string }[] }>;
    const without = (type: string, status: string) =>
      config({
        types: {
          ...types,
          [type]: { ...types[type], statuses: types[type].statuses.filter(s => s.name !== status) },
        },
      });
    expect(() => resolveConfig(dir, without("decision", "superseded"))).toThrow(
      /types\.decision\.statuses: Expected a "superseded" status/,
    );
    expect(() => resolveConfig(dir, without("report", "resolved"))).toThrow(
      /types\.report\.statuses: Expected a "resolved" status/,
    );
  });

  it("checks the version before the schema: older means migrate, newer means upgrade", () => {
    const dir = makeDir();
    const { version: _version, ...unversioned } = config();
    expect(() => resolveConfig(dir, unversioned)).toThrow(/version 0 \(no version field\).*reasonry migrate/);
    // An old shape with no version gets "migrate", not a list of unknown fields.
    expect(() => resolveConfig(dir, { roots: { source: "s", wiki: "w" } })).toThrow(/reasonry migrate/);
    expect(() => resolveConfig(dir, config({ version: 2 }))).toThrow(/version 2.*reasonry migrate/);
    expect(() => resolveConfig(dir, config({ version: 4 }))).toThrow(/version 4.*Upgrade reasonry/);
  });

  it("honors an explicit config path, resolved against the root, and ignores the root's own file", () => {
    const explicitDir = makeDir();
    const cfgPath = join(explicitDir, "explicit.json");
    writeFileSync(cfgPath, JSON.stringify(config({ roots: { source: "explicit/src", wiki: "explicit/wiki" } })));
    const cwdDir = makeDir();
    writeFileSync(
      join(cwdDir, "reasonry.config.json"),
      JSON.stringify(config({ roots: { source: "ignored/src", wiki: "ignored/wiki" } })),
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

  it.each(["docs-mcp.config.json", "wikiphant.config.json"])(
    "names the migration when the folder holds %s, an earlier engine's configuration",
    name => {
      const dir = makeDir();
      writeFileSync(join(dir, name), "{}");
      expect(() => discoverConfig({ cwd: dir })).toThrow(new RegExp(`${name}.*reasonry migrate`));
    },
  );

  it("falls back to .reasonry.json and prefers reasonry.config.json", () => {
    const dot = makeDir();
    writeFileSync(join(dot, ".reasonry.json"), JSON.stringify(config({ roots: { source: "dot/src", wiki: "w" } })));
    expect(resolveConfig(dot, discoverConfig({ cwd: dot }).fileConfig).roots.source).toBe(join(dot, "dot/src"));

    const both = makeDir();
    writeFileSync(
      join(both, "reasonry.config.json"),
      JSON.stringify(config({ roots: { source: "primary/src", wiki: "w" } })),
    );
    writeFileSync(
      join(both, ".reasonry.json"),
      JSON.stringify(config({ roots: { source: "fallback/src", wiki: "w" } })),
    );
    expect(resolveConfig(both, discoverConfig({ cwd: both }).fileConfig).roots.source).toBe(join(both, "primary/src"));
  });

  it("an engine snapshots its config at creation; a rewritten file needs a new engine", () => {
    const dir = makeDir();
    const file = join(dir, "reasonry.config.json");
    writeFileSync(file, JSON.stringify(config({ roots: { source: "first/src", wiki: "w" } })));
    const a = createEngineFromDir(dir);
    expect(a.config).toBe(a.config);
    writeFileSync(file, JSON.stringify(config({ roots: { source: "second/src", wiki: "w" } })));
    expect(a.config.roots.source).toBe(join(dir, "first/src"));
    expect(createEngineFromDir(dir).config.roots.source).toBe(join(dir, "second/src"));
  });

  it("keeps absolute roots as they are", () => {
    const dir = makeDir();
    const cfg = resolveConfig(dir, config({ roots: { source: "/abs/src", wiki: "/abs/wiki" } }));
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
    expect(readPackageInfo(dir)).toEqual({ name: "reasonry", version: "0.0.0" });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ description: "no name or version here" }));
    expect(readPackageInfo(dir)).toEqual({ name: "reasonry", version: "0.0.0" });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "my-pkg", version: "9.9.9" }));
    expect(readPackageInfo(dir)).toEqual({ name: "my-pkg", version: "9.9.9" });
  });
});

describe("findWorkspaceDir", () => {
  /** A folder under `dir` with a config file. */
  function workspace(dir: string, rel: string): string {
    mkdirSync(join(dir, rel), { recursive: true });
    writeFileSync(join(dir, rel, "reasonry.config.json"), JSON.stringify(config()));
    return join(dir, rel);
  }

  it("is the start folder when that folder holds a config file, even next to a reasonry folder", () => {
    const dir = makeDir();
    writeFileSync(join(dir, "reasonry.config.json"), JSON.stringify(config()));
    workspace(dir, "reasonry");
    expect(findWorkspaceDir(dir)).toBe(dir);
  });

  it("is the reasonry folder of a start folder without a config file, and an engine starts there", () => {
    const dir = makeDir();
    const kb = workspace(dir, "reasonry");
    expect(findWorkspaceDir(dir)).toBe(kb);
    expect(createEngineFromDir(dir).root).toBe(kb);
  });

  it("never searches: a workspace in any other folder under the start folder doesn't count", () => {
    const dir = makeDir();
    workspace(dir, "docs/kb");
    expect(findWorkspaceDir(dir)).toBe(dir);
    expect(() => createEngineFromDir(dir)).toThrow(/No reasonry\.config\.json/);
  });
});
