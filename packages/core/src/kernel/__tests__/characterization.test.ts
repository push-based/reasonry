import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { yamlString } from "../md/yaml.js";
import { parseFrontmatter } from "../md/frontmatter.js";
import {
  getInitiativeSlugs,
  getInitiativeDirs,
  getDefaultScanDirs,
  collectFiles,
  walkMarkdown,
  findFileById,
} from "../fs/walk.js";
import { SKIP_FILES, WIKI_SKIP_FILES, STATUS_FOLDERS, REPORT_STATUSES, REPORT_SEVERITIES } from "../doc/constants.js";
import { initiativeDir } from "../config/layout.js";
import { TempWorkspace } from "@docs-mcp/test-utils";

// ── Characterization: kernel primitives with no direct coverage ──────────────
//
// These four modules are the seam the planned library swaps cut through — the
// `yaml` package would replace the frontmatter splicer, tinyglobby the directory
// walkers — and each of them currently has behaviour that is load-bearing but
// asserted nowhere:
//
//   * yaml.ts   — yamlString exists because a `"` or `\` in a value corrupts the
//                 WHOLE frontmatter block, and parseFrontmatter swallows the error
//                 and returns null, so the document silently loses its id. The
//                 round-trip through parseFrontmatter IS the contract; the negative
//                 control below shows what breaks without it.
//   * walk.ts   — which paths the recursion reaches, what it does with unparseable
//                 files, and the fact that it neither dedupes overlapping dirs nor
//                 matches ids case-insensitively.
//   * engine path helpers — every path is relative to the engine's root; caching the
//                 root at import would break every TempWorkspace-based suite.
//   * constants.ts — the skip regexes' exact matching rules, and the status enums
//                 whose removed members (`pending`, `acknowledged`) must stay removed.
//
// walk.ts's mainline is already covered by kernel/fs/__tests__/walk.test.ts and the
// id patterns by kernel/doc/__tests__/id-patterns.test.ts; only the gaps are here.

// ── yaml.ts ─────────────────────────────────────────────────────────────────

/** Build a one-key frontmatter block the way scaffold.ts does, and read it back. */
function roundTrip(value: string): unknown {
  const md = `---\ndoc_type: adr\nid: ADR-PROJ-0001\ntitle: ${yamlString(value)}\n---\n\nbody\n`;
  return parseFrontmatter(md)?.title;
}

describe("yamlString — round-trip through parseFrontmatter", () => {
  it("survives a value containing double quotes", () => {
    expect(yamlString('He said "no" twice')).toBe('"He said \\"no\\" twice"');
    expect(roundTrip('He said "no" twice')).toBe('He said "no" twice');
  });

  it("survives a value containing backslashes", () => {
    expect(roundTrip("C:\\Users\\alpha")).toBe("C:\\Users\\alpha");
    // A trailing backslash is the nastiest case: unescaped it would escape the
    // closing quote and swallow the rest of the block.
    expect(roundTrip("ends with a backslash \\")).toBe("ends with a backslash \\");
  });

  it("survives YAML-significant leading characters and the document marker", () => {
    for (const value of [
      "# not a comment",
      "- not a list item",
      "*anchor",
      "&anchor",
      "!tag",
      ">folded",
      "---",
      "[]",
      "{}",
    ]) {
      expect(roundTrip(value), `value ${JSON.stringify(value)} must round-trip`).toBe(value);
    }
  });

  it("keeps a value that would otherwise parse as a non-string a string", () => {
    // Unquoted these would come back as a boolean, a number with the leading zeros
    // eaten, and a Date normalized to "2026-01-01" by the frontmatter parser.
    expect(roundTrip("true")).toBe("true");
    expect(roundTrip("0012")).toBe("0012");
    expect(roundTrip("2026-01-01")).toBe("2026-01-01");
    expect(roundTrip("key: value")).toBe("key: value");
  });

  it("escapes control characters so the block stays one line", () => {
    expect(yamlString("line one\nline two\tend")).toBe('"line one\\nline two\\tend"');
    expect(roundTrip("line one\nline two\tend")).toBe("line one\nline two\tend");
  });

  it("emits an empty value as an explicit empty scalar", () => {
    expect(yamlString("")).toBe('""');
    expect(roundTrip("")).toBe("");
  });

  it("hand-wrapping the same value instead loses the ENTIRE frontmatter block", () => {
    // The failure mode yamlString exists to prevent: the stray `"` closes the scalar
    // early, js-yaml rejects the document, and parseFrontmatter's catch returns null.
    // The document does not read back with a mangled title — it reads back with no
    // frontmatter at all, so it has no id and no doc_type downstream.
    const naive = `---\ndoc_type: adr\nid: ADR-PROJ-0001\ntitle: "He said "no" twice"\n---\n\nbody\n`;
    expect(parseFrontmatter(naive)).toBeNull();
  });
});

// ── walk.ts ─────────────────────────────────────────────────────────────────

describe("walk.ts — traversal edges", () => {
  let ws: TempWorkspace;
  let decisionsDir: string;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    decisionsDir = join(ws.sourceRoot, "my-initiative", "decisions");

    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-0001-alpha.md",
      { doc_type: "adr", id: "ADR-PROJ-0001", title: "Alpha", status: "accepted", initiative: "my-initiative" },
      "# Alpha",
    );
    // A DIRECTORY whose name matches SKIP_FILES. The skip test runs on file entries
    // only, so the recursion still descends and collects what is inside.
    ws.writeSource(
      "my-initiative/decisions/README/ADR-PROJ-0002-beta.md",
      { doc_type: "adr", id: "ADR-PROJ-0002", title: "Beta", status: "accepted", initiative: "my-initiative" },
      "# Beta",
    );
    // Non-.md siblings, including an upper-case extension.
    ws.writeRaw(join(decisionsDir, "accepted", "notes.txt"), "not markdown\n");
    ws.writeRaw(join(decisionsDir, "accepted", "notes.markdown"), "not markdown either\n");
    ws.writeRaw(join(decisionsDir, "accepted", "NOTES.MD"), "wrong case\n");
    // Starts with `---` so parseFrontmatter tries to parse it, then js-yaml fails on
    // the unterminated scalar. A distinct input class from "no frontmatter at all".
    ws.writeRaw(
      join(decisionsDir, "accepted", "broken.md"),
      `---\ntitle: "unterminated\nid: ADR-PROJ-0003\n---\n\nbody\n`,
    );
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  it("recurses into a directory whose name matches SKIP_FILES", async () => {
    const files = await collectFiles(decisionsDir);
    // README/ is descended into; broken.md is collected (the skip is by name, the
    // parse happens later); the three non-.md files are dropped.
    expect(files.map(f => f.replace(decisionsDir + "/", "")).sort()).toEqual([
      "README/ADR-PROJ-0002-beta.md",
      "accepted/ADR-PROJ-0001-alpha.md",
      "accepted/broken.md",
    ]);
  });

  it("drops a file with unparseable frontmatter but keeps walking", async () => {
    const docs = await walkMarkdown([decisionsDir]);
    // broken.md is silently discarded by the `if (!frontmatter) continue` guard —
    // no throw, no diagnostic, and the rest of the directory still arrives.
    expect(docs.map(d => d.frontmatter.id).sort()).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0002"]);
  });

  it("returns a document once per directory when the directory list overlaps", async () => {
    const accepted = join(decisionsDir, "accepted");
    const docs = await walkMarkdown([decisionsDir, accepted]);
    // No dedup by path: ADR-PROJ-0001 lives under both entries, so it comes back
    // twice. Callers that concatenate scan roots (refs.ts merges the initiative dirs
    // with an explicit `dirs` option) can double-count as a result.
    expect(docs.map(d => d.frontmatter.id).sort()).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0001", "ADR-PROJ-0002"]);
  });

  it("matches findFileById ids exactly, including case", async () => {
    expect((await findFileById(ws.engine, "ADR-PROJ-0001"))?.frontmatter.id).toBe("ADR-PROJ-0001");
    // `frontmatter.id === targetId` — no normalization on either side.
    expect(await findFileById(ws.engine, "adr-proj-0001")).toBeNull();
    expect(await findFileById(ws.engine, " ADR-PROJ-0001")).toBeNull();
  });
});

describe("walk.ts — a source root that does not exist", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    // Delete the configured source root out from under the loaded config.
    rmSync(ws.sourceRoot, { recursive: true, force: true });
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  it("degrades to empty slug lists instead of throwing", () => {
    // readdirSync throws ENOENT; the catch turns it into an empty corpus.
    expect(getInitiativeSlugs(ws.engine)).toEqual([]);
    expect(getInitiativeDirs(ws.engine)).toEqual([]);
  });

  it("still offers the shared reports directory as a scan dir", () => {
    // getDefaultScanDirs derives the reports path from config, not from disk, so it
    // survives a missing source root — with no per-initiative subdirs to go with it.
    expect(getDefaultScanDirs(ws.engine)).toEqual([ws.engine.reportsRoot]);
  });
});

// ── engine path helpers ──────────────────────────────────────────────────────

describe("engine path helpers — every path is relative to the engine's root", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
  });

  afterAll(() => ws.cleanup());

  it("reports the workspace root it was built over", () => {
    expect(ws.engine.root).toBe(ws.root);
  });

  it("makes a path workspace-relative, and escapes upward with ..", () => {
    expect(ws.engine.relativePath(join(ws.root, "source", "initiatives", "my-initiative"))).toBe(
      join("source", "initiatives", "my-initiative"),
    );
    // A path outside the workspace is not rejected — it comes back as a traversal.
    expect(ws.engine.relativePath(join(ws.root, "..", "elsewhere", "x.md"))).toBe(join("..", "elsewhere", "x.md"));
    // The root itself relativizes to the empty string, not "." — a value that reads
    // as "no path" if it is ever concatenated.
    expect(ws.engine.relativePath(ws.root)).toBe("");
  });

  it("joins relative paths onto the root but passes absolute ones through", () => {
    const initiative = initiativeDir(ws.sourceRoot, "my-initiative");
    expect(ws.engine.resolvePath("source", "initiatives")).toBe(join(ws.root, "source", "initiatives"));
    expect(ws.engine.resolvePath(initiative)).toBe(initiative);
    // The segments are joined BEFORE the absolute check, so a leading absolute
    // segment wins for the whole call.
    expect(ws.engine.resolvePath(ws.root, "wiki")).toBe(join(ws.root, "wiki"));
  });
});

// ── constants.ts ────────────────────────────────────────────────────────────

describe("constants.ts — skip patterns", () => {
  it("SKIP_FILES matches a prefix, so a longer name starting with it is skipped too", () => {
    expect(SKIP_FILES.test("README.md")).toBe(true);
    expect(SKIP_FILES.test("READMEs-and-more.md")).toBe(true); // prefix only, no delimiter
    expect(SKIP_FILES.test("_template-adr.md")).toBe(true);
    expect(SKIP_FILES.test("AUDIT-2026.md")).toBe(true);
    // Anchored at the start, and case-sensitive.
    expect(SKIP_FILES.test("my-README.md")).toBe(false);
    expect(SKIP_FILES.test("readme.md")).toBe(false);
    expect(SKIP_FILES.test("ADR-PROJ-0001-readme.md")).toBe(false);
  });

  it("WIKI_SKIP_FILES requires the name to be followed by a literal dot", () => {
    expect(WIKI_SKIP_FILES.test("index.md")).toBe(true);
    expect(WIKI_SKIP_FILES.test("SCHEMA.md")).toBe(true);
    expect(WIKI_SKIP_FILES.test("log.md")).toBe(true);
    expect(WIKI_SKIP_FILES.test("README.md")).toBe(true);
    // The `\.` is what separates it from SKIP_FILES' bare prefix match: a page whose
    // name merely starts with one of these words is a real page and is kept.
    expect(WIKI_SKIP_FILES.test("indexes.md")).toBe(false);
    expect(WIKI_SKIP_FILES.test("logging.md")).toBe(false);
    expect(WIKI_SKIP_FILES.test("Index.md")).toBe(false);
    expect(WIKI_SKIP_FILES.test("schema.md")).toBe(false);
    // It does NOT inherit SKIP_FILES' entries — it replaces them at the call site.
    expect(WIKI_SKIP_FILES.test("_template-page.md")).toBe(false);
  });
});

describe("constants.ts — status and severity enums", () => {
  it("maps every ADR status to a folder of the same name, with no `pending`", () => {
    // The folder name IS the status; `pending` was a second spelling of `proposed`
    // and was removed. A reintroduced alias must fail here rather than quietly
    // creating a folder that matches no status.
    for (const [status, folder] of Object.entries(STATUS_FOLDERS)) {
      expect(folder, `status ${status} must map to a folder of the same name`).toBe(status);
    }
    expect(Object.keys(STATUS_FOLDERS).sort()).toEqual([
      "accepted",
      "archived",
      "blocked",
      "draft",
      "proposed",
      "rejected",
      "superseded",
    ]);
  });

  it("keeps the report lifecycle at three states, with no `acknowledged`", () => {
    // `acknowledged` carried no field of its own and was always skippable, so it was
    // a second name for `open`.
    expect(REPORT_STATUSES).toEqual(["open", "resolved", "rejected"]);
  });

  it("orders report severities low → high", () => {
    // Consumers render this list in order; reversing it would silently invert every
    // severity picker without failing a type check.
    expect(REPORT_SEVERITIES).toEqual(["low", "medium", "high"]);
  });
});
