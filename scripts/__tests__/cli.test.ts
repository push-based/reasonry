/**
 * The `wikiphant` dispatcher, driven in-process against a temp workspace. What the
 * commands print is what a person or an agent reads after a run, so the assertions are
 * on the text as well as the exit code.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { main, USAGE } from "@push-based/wikiphant/main.js";

let ws: TempWorkspace;
let logs: string[];
let errs: string[];

beforeEach(() => {
  ws = new TempWorkspace();
  ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x"] });
  ws.writeSource("my-initiative/decisions/DEC-PROJ-0001.md", {
    doc_type: "decision",
    id: "DEC-PROJ-0001",
    title: "Alpha",
    status: "accepted",
    initiative: "my-initiative",
    date: "2026-01-01",
    tags: ["topic/x"],
    owners: ["x"],
    reviewers: ["y"],
    links: [],
  });
  logs = [];
  errs = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => {
    logs.push(a.join(" "));
  });
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => {
    errs.push(a.join(" "));
  });
  vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
    errs.push(String(chunk));
    return true;
  });
  vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
    logs.push(String(chunk));
    return true;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  ws.cleanup();
});

const io = () => ({ cwd: ws.root });

describe("wikiphant check", () => {
  it("passes a clean workspace and prints the tally", async () => {
    expect(await main(["check"], io())).toBe(0);
    const text = logs.join("\n");
    expect(text).toContain("  [ ok ] source      0 error(s), 0 warning(s)");
    expect(text).toContain("  [ ok ] initiative  0 error(s), 0 warning(s)");
    expect(text).toContain("PASSED — 0 error(s), 0 warning(s)");
  });

  it("fails on a schema error and lists it", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0002.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0002",
      title: "Bad",
      status: "not-a-status",
      initiative: "my-initiative",
      date: "2026-01-01",
      tags: ["topic/x"],
      owners: ["x"],
      reviewers: ["y"],
      links: [],
    });
    expect(await main(["check"], io())).toBe(1);
    const text = logs.join("\n");
    expect(text).toMatch(/\[FAIL\] source      1 error\(s\)/);
    expect(text).toContain("source errors:");
    expect(text).toContain('DEC-PROJ-0002: Invalid status "not-a-status"');
    expect(text).toContain("FAILED — 1 error(s)");
  });

  it("--strict fails on warnings and says so", async () => {
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0003.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0003",
      title: "Warn",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
      tags: ["topic/x"],
      owners: ["x"],
      reviewers: ["y"],
      links: [],
      zebra: 1,
    });
    expect(await main(["check", "--strict"], io())).toBe(1);
    expect(logs.join("\n")).toContain("(strict: warnings fail)");
    expect(await main(["check"], io())).toBe(0);
  });
});

describe("wikiphant check and graph.json", () => {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: ws.root, stdio: "ignore" });
  const addDoc = () =>
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0002.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0002",
      title: "Beta",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-02",
      tags: ["topic/x"],
      owners: ["x"],
      reviewers: ["y"],
      links: [],
    });

  it("leaves an untracked graph.json alone, stale or not", async () => {
    expect(await main(["graph", "build"], io())).toBe(0);
    addDoc();
    logs = [];
    expect(await main(["check"], io())).toBe(0);
    expect(logs.join("\n")).not.toMatch(/\] graph /);
  });

  it("requires a tracked graph.json to match the corpus, names what changed, and passes after a rebuild", async () => {
    expect(await main(["graph", "build"], io())).toBe(0);
    git("init", "-q");
    git("add", "graph.json");
    logs = [];
    expect(await main(["check"], io())).toBe(0);
    expect(logs.join("\n")).toContain("  [ ok ] graph       tracked, fresh");

    addDoc();
    logs = [];
    expect(await main(["check"], io())).toBe(1);
    const text = logs.join("\n");
    expect(text).toContain("  [FAIL] graph       tracked, stale: 1 file(s) changed since it was built");
    expect(text).toContain("graph errors:");
    expect(text).toContain("run `wikiphant graph build` and commit the result");
    expect(text).toContain("  - changed: source/initiatives/my-initiative/decisions/DEC-PROJ-0002.md");
    expect(text).toContain("FAILED — 0 error(s), 0 warning(s)");

    expect(await main(["graph", "build"], io())).toBe(0);
    logs = [];
    expect(await main(["check"], io())).toBe(0);
    expect(logs.join("\n")).toContain("  [ ok ] graph       tracked, fresh");
  });
});

describe("wikiphant validate", () => {
  it("prints the same report the validate tool prints", async () => {
    expect(await main(["validate", "--target=source"], io())).toBe(0);
    const text = logs.join("\n");
    expect(text).toContain("# Validation Report (source)");
    expect(text).toContain("**Valid:** Yes");
    expect(text).toContain("✅ All checks passed.");
  });

  it("rejects dirs with a target that scans no directory, and an unknown target, as usage errors", async () => {
    expect(await main(["validate", "--target=all", "--dirs=x"], io())).toBe(2);
    expect(errs.join("\n")).toContain('`dirs` cannot be combined with target "all"');
    expect(await main(["validate", "--target=nope"], io())).toBe(2);
    expect(await main(["validate", "some/path.md"], io())).toBe(2);
  });

  it("--files reports findings for the named file and stays exit 0", async () => {
    const rel = "source/initiatives/my-initiative/decisions/DEC-PROJ-0009.md";
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0009.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0009",
      title: "Bad",
      status: "not-a-status",
      initiative: "my-initiative",
      date: "2026-01-01",
      tags: ["topic/x"],
      owners: ["x"],
      reviewers: ["y"],
      links: [],
    });
    expect(await main(["validate", "--files", rel], io())).toBe(0);
    const text = logs.join("\n");
    expect(text).toContain("wikiphant validate-file: 1 error(s), 0 warning(s) in 1 file(s)");
    expect(text).toContain(`\n${rel}`);
    expect(text).toContain('  ❌ Invalid status "not-a-status"');
    expect(text).toContain(
      "Fix against the frontmatter schemas in packages/core/src/features/validate/source-schema.ts",
    );
    // --strict turns the findings into a failure.
    expect(await main(["validate", "--files", "--strict", rel], io())).toBe(1);
  });

  it("--files is silent for a clean file and for a path outside the corpus", async () => {
    expect(
      await main(["validate", "--files", "source/initiatives/my-initiative/decisions/DEC-PROJ-0001.md"], io()),
    ).toBe(0);
    expect(await main(["validate", "--files", "README.md"], io())).toBe(0);
    expect(logs).toEqual([]);
  });
});

describe("wikiphant graph build", () => {
  it("writes graph.json under the workspace root and prints the rebuilt line", async () => {
    expect(await main(["graph", "build"], io())).toBe(0);
    expect(logs.join("\n")).toMatch(/✅ Graph rebuilt: 1 nodes, 0 edges\. Graph schema v\d+\./);
    const graphPath = join(ws.root, "graph.json");
    expect(existsSync(graphPath)).toBe(true);
    expect(Object.keys(JSON.parse(readFileSync(graphPath, "utf-8")).nodes)).toEqual(["DEC-PROJ-0001"]);
  });

  it("is a usage error without the build subcommand", async () => {
    expect(await main(["graph"], io())).toBe(2);
    expect(await main(["graph", "nope"], io())).toBe(2);
  });
});

describe("dispatcher", () => {
  it("prints usage for help, and usage plus the unknown name for anything else", async () => {
    expect(await main(["--help"], io())).toBe(0);
    expect(logs.join("")).toBe(USAGE);
    expect(await main(["nope"], io())).toBe(2);
    expect(errs.join("")).toContain('wikiphant: unknown command "nope"');
    expect(await main([], io())).toBe(2);
  });

  it("prints the engine's version for --version", async () => {
    expect(await main(["--version"], io())).toBe(0);
    expect(logs.join("")).toMatch(/^\d+\.\d+\.\d+\n$/);
  });

  it("prints a command's own usage for --help or -h, before the command runs", async () => {
    for (const command of ["init", "serve", "check", "validate", "graph", "upsert", "viz", "migrate", "compile"]) {
      logs = [];
      expect(await main([command, "--help"], io())).toBe(0);
      expect(logs.join("")).toMatch(new RegExp(`^usage: wikiphant\\n  ${command}\\b`));
    }
    logs = [];
    expect(await main(["validate", "-h"], io())).toBe(0);
    expect(logs.join("")).toContain("validate --files");
  });

  it("reports an unknown flag as a usage error with the command's usage, not a stack trace", async () => {
    expect(await main(["check", "--nope"], io())).toBe(2);
    const text = errs.join("");
    expect(text).toContain("wikiphant check: Unknown option '--nope'");
    expect(text).toContain("  check [--strict]");
  });
});

describe("wikiphant compile", () => {
  it("prints the validated configuration as JSON", async () => {
    expect(await main(["compile"], io())).toBe(0);
    const printed = JSON.parse(logs.join(""));
    expect(printed.config.version).toBe(2);
    expect(printed.config.roots).toEqual({ source: "source/initiatives", wiki: "wiki" });
    expect(Object.keys(printed.config)).toEqual(
      Object.keys(JSON.parse(readFileSync(join(ws.root, "wikiphant.config.json"), "utf-8"))),
    );
  });

  it("adds one initiative's manifest, and refuses an unknown initiative", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    expect(await main(["compile", "--initiative=my-initiative"], io())).toBe(0);
    const printed = JSON.parse(logs.join(""));
    expect(printed.initiatives).toEqual(["my-initiative"]);
    expect(printed.manifest.prefix).toBe("PROJ");
    expect(await main(["compile", "--initiative=nope"], io())).toBe(1);
    expect(errs.join("")).toContain('No initiative "nope"');
  });

  it("refuses a configuration the engine refuses, with the message and no stack", async () => {
    writeFileSync(join(ws.root, "wikiphant.config.json"), JSON.stringify({ roots: { source: "s", wiki: "w" } }));
    expect(await main(["compile"], io())).toBe(1);
    expect(errs.join("")).toMatch(/^wikiphant: .*wikiphant\.config\.json: .*Run `wikiphant migrate`/);
  });
});

describe("wikiphant migrate", () => {
  it("plans by default, applies with --execute, and then finds nothing to do", async () => {
    writeFileSync(
      join(ws.root, "wikiphant.config.json"),
      JSON.stringify({ roots: { source: "source/initiatives", wiki: "wiki" } }),
    );
    expect(await main(["migrate"], io())).toBe(0);
    expect(logs.join("")).toMatch(/Planned \(dry run/);
    expect(JSON.parse(readFileSync(join(ws.root, "wikiphant.config.json"), "utf-8")).version).toBeUndefined();

    expect(await main(["migrate", "--execute"], io())).toBe(0);
    expect(JSON.parse(readFileSync(join(ws.root, "wikiphant.config.json"), "utf-8")).version).toBe(2);
    logs = [];
    expect(await main(["migrate"], io())).toBe(0);
    expect(logs.join("")).toMatch(/up to date/);
  });

  it("rejects an unknown flag as a usage error", async () => {
    expect(await main(["migrate", "--force"], io())).toBe(2);
  });
});
