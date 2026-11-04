import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { join } from "node:path";
import { TempWorkspace, presetConfig } from "@docs-mcp/test-utils";
import { initiativeDir } from "../../config/layout.js";
import { roleFolders } from "../../config/types.js";
import {
  getInitiativeSlugs,
  getInitiativeDirs,
  getDefaultScanDirs,
  dirExists,
  fileExists,
  collectFiles,
  walkMarkdown,
  findFileById,
} from "../walk.js";

// walk.ts mixes two flavors of function: engine-driven ones (getInitiativeSlugs /
// getInitiativeDirs / getDefaultScanDirs read the engine's roots) and explicit-path
// ones (collectFiles / walkMarkdown take dirs). We build one read-only fixture
// workspace and exercise both against it.

let ws: TempWorkspace;
let decisionsDir: string;
let proposalsDir: string;
let contextDir: string;
let adr0001Path: string;

beforeAll(() => {
  ws = new TempWorkspace();
  ws.addInitiative("my-initiative", {
    adr_prefix: "ADR-PROJ",
    tags: ["topic/x", "kind/decision"],
    recommends: ["summary"],
  });
  ws.addInitiative("other-initiative", {
    adr_prefix: "ADR-OPS",
    tags: ["topic/y"],
    recommends: ["summary"],
  });

  // Accepted ADR (nested subdir → exercises recursion).
  adr0001Path = ws.writeSource(
    "my-initiative/decisions/accepted/ADR-PROJ-0001-alpha.md",
    {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "Alpha decision",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-07-08",
      tags: ["topic/x", "kind/decision"],
    },
    "Decision body alpha",
  );
  // Draft ADR in a sibling subdir.
  ws.writeSource(
    "my-initiative/decisions/draft/ADR-PROJ-0002-beta.md",
    {
      doc_type: "adr",
      id: "ADR-PROJ-0002",
      title: "Beta decision",
      status: "draft",
      initiative: "my-initiative",
      date: "2026-07-08",
      tags: ["topic/x"],
    },
    "Decision body beta",
  );
  // Files that must be skipped by SKIP_FILES (matched by filename).
  ws.writeRaw(
    join(decisionsRoot(), "README.md"),
    "---\ndoc_type: adr\nid: SHOULD-SKIP-README\ntitle: nope\n---\n\nbody\n",
  );
  ws.writeRaw(
    join(decisionsRoot(), "_template-adr.md"),
    "---\ndoc_type: adr\nid: SHOULD-SKIP-TEMPLATE\ntitle: nope\n---\n\nbody\n",
  );

  // Proposal (RFC) + a markdown file with NO frontmatter (must be skipped by walkMarkdown).
  ws.writeSource(
    "my-initiative/proposals/RFC-0001-gamma.md",
    {
      doc_type: "rfc",
      id: "RFC-0001",
      title: "Gamma proposal",
      status: "proposed",
      initiative: "my-initiative",
      date: "2026-07-08",
      tags: ["topic/x"],
    },
    "Proposal body gamma",
  );
  ws.writeRaw(join(proposalsRoot(), "notes.md"), "Just plain notes, no frontmatter here.\n");

  // Context doc — deliberately in context/, which is NOT a default scan subdir.
  ws.writeSource(
    "my-initiative/context/glossary.md",
    {
      doc_type: "context",
      id: "CONTEXT-GLOSSARY",
      title: "Glossary",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-07-08",
    },
    "Glossary body",
  );

  // Evidence in the other initiative.
  ws.writeSource(
    "other-initiative/evidence/EVID-0001-delta.md",
    {
      doc_type: "evidence",
      id: "EVID-0001",
      title: "Delta evidence",
      status: "accepted",
      initiative: "other-initiative",
      date: "2026-07-08",
      tags: ["topic/y"],
    },
    "Evidence body delta",
  );

  // Report (lives under source/reports/, which IS in the default scan dirs).
  ws.writeReport("RPT-0001-report.md", {
    doc_type: "report",
    id: "RPT-0001",
    title: "Drift report",
    status: "open",
    initiative: "my-initiative",
    date: "2026-07-08",
  });

  ws.reset();

  decisionsDir = decisionsRoot();
  proposalsDir = proposalsRoot();
  contextDir = join(initiativeDir(ws.sourceRoot, "my-initiative"), "context");
});

function decisionsRoot(): string {
  return join(ws.sourceRoot, "my-initiative", "decisions");
}
function proposalsRoot(): string {
  return join(ws.sourceRoot, "my-initiative", "proposals");
}

afterAll(() => {
  ws?.cleanup();
});

describe("getInitiativeSlugs", () => {
  it("returns the initiative directory names under the source root", () => {
    expect([...getInitiativeSlugs(ws.engine)].sort()).toEqual(["my-initiative", "other-initiative"]);
  });
});

describe("getInitiativeDirs", () => {
  it("maps each slug to an absolute initiative path", () => {
    const dirs = [...getInitiativeDirs(ws.engine)].sort();
    expect(dirs).toEqual(
      [initiativeDir(ws.sourceRoot, "my-initiative"), initiativeDir(ws.sourceRoot, "other-initiative")].sort(),
    );
  });
});

describe("getDefaultScanDirs", () => {
  it("yields the role folders of the type blocks for every initiative plus the shared reports dir", () => {
    const dirs = getDefaultScanDirs(ws.engine);
    const folders = roleFolders(ws.engine.config);
    expect(folders).toEqual(["decisions", "proposals", "evidence"]);
    // 2 initiatives * 3 role folders + 1 reports dir
    expect(dirs.length).toBe(2 * folders.length + 1);
    for (const sub of folders) {
      expect(dirs).toContain(join(initiativeDir(ws.sourceRoot, "my-initiative"), sub));
      expect(dirs).toContain(join(initiativeDir(ws.sourceRoot, "other-initiative"), sub));
    }
    expect(dirs).toContain(ws.engine.reportsRoot);
  });

  it("does not include the non-scanned context subdir", () => {
    expect(getDefaultScanDirs(ws.engine)).not.toContain(join(initiativeDir(ws.sourceRoot, "my-initiative"), "context"));
  });
});

describe("dirExists", () => {
  it("is true for an existing directory", async () => {
    expect(await dirExists(ws.sourceRoot)).toBe(true);
    expect(await dirExists(decisionsDir)).toBe(true);
  });
  it("is false for a missing path", async () => {
    expect(await dirExists(join(ws.sourceRoot, "no-such-dir"))).toBe(false);
  });
  it("is false when the path is a file, not a directory", async () => {
    expect(await dirExists(adr0001Path)).toBe(false);
  });
});

describe("fileExists", () => {
  it("is true for an existing file", async () => {
    expect(await fileExists(adr0001Path)).toBe(true);
  });
  it("is false for a directory", async () => {
    expect(await fileExists(decisionsDir)).toBe(false);
  });
  it("is false for a missing path", async () => {
    expect(await fileExists(join(decisionsDir, "ghost.md"))).toBe(false);
  });
});

describe("collectFiles", () => {
  it("recursively collects markdown, skipping SKIP_FILES matches", async () => {
    const files = await collectFiles(decisionsDir);
    // README.md and _template-adr.md are skipped; the two nested ADRs remain.
    expect(files.length).toBe(2);
    expect(files.some(f => f.endsWith("ADR-PROJ-0001-alpha.md"))).toBe(true);
    expect(files.some(f => f.endsWith("ADR-PROJ-0002-beta.md"))).toBe(true);
    expect(files.some(f => f.endsWith("README.md"))).toBe(false);
    expect(files.some(f => f.endsWith("_template-adr.md"))).toBe(false);
  });

  it("returns an empty array for a non-existent directory", async () => {
    expect(await collectFiles(join(ws.sourceRoot, "nope"))).toEqual([]);
  });

  it("honors a custom skip pattern that REPLACES the default", async () => {
    // A custom skip overrides SKIP_FILES entirely: /alpha/ drops the alpha ADR,
    // but README.md / _template-adr.md (default-skipped) now reappear.
    const files = await collectFiles(decisionsDir, /alpha/);
    expect(files.some(f => f.endsWith("ADR-PROJ-0001-alpha.md"))).toBe(false);
    expect(files.some(f => f.endsWith("ADR-PROJ-0002-beta.md"))).toBe(true);
    expect(files.some(f => f.endsWith("README.md"))).toBe(true);
    expect(files.some(f => f.endsWith("_template-adr.md"))).toBe(true);
    expect(files.length).toBe(3);
  });
});

describe("walkMarkdown", () => {
  it("parses markdown docs into ParsedDocument entries", async () => {
    const docs = await walkMarkdown([decisionsDir]);
    expect(docs.length).toBe(2);
    const ids = docs.map(d => d.frontmatter.id).sort();
    expect(ids).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0002"]);
    const alpha = docs.find(d => d.frontmatter.id === "ADR-PROJ-0001")!;
    expect(alpha.path).toBe(adr0001Path);
    expect(alpha.body).toContain("Decision body alpha");
    expect(alpha.raw.startsWith("---")).toBe(true);
  });

  it("skips markdown files without frontmatter", async () => {
    const docs = await walkMarkdown([proposalsDir]);
    // proposals/ holds RFC-0001 (valid) + notes.md (no frontmatter → skipped)
    expect(docs.length).toBe(1);
    expect(docs[0].frontmatter.id).toBe("RFC-0001");
  });

  it("applies an optional path filter", async () => {
    const docs = await walkMarkdown([decisionsDir], p => p.includes("0001"));
    expect(docs.length).toBe(1);
    expect(docs[0].frontmatter.id).toBe("ADR-PROJ-0001");
  });

  it("silently skips directories that do not exist", async () => {
    const docs = await walkMarkdown([join(ws.sourceRoot, "ghost-dir")]);
    expect(docs).toEqual([]);
  });

  it("aggregates across multiple directories", async () => {
    const docs = await walkMarkdown([decisionsDir, proposalsDir]);
    expect(docs.map(d => d.frontmatter.id).sort()).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0002", "RFC-0001"]);
  });
});

describe("findFileById", () => {
  it("resolves an ADR by exact id across the default scan dirs", async () => {
    const found = await findFileById(ws.engine, "ADR-PROJ-0001");
    expect(found).not.toBeNull();
    expect(found!.frontmatter.id).toBe("ADR-PROJ-0001");
    expect(found!.path).toBe(adr0001Path);
  });

  it("resolves an evidence doc in another initiative", async () => {
    const found = await findFileById(ws.engine, "EVID-0001");
    expect(found?.frontmatter.id).toBe("EVID-0001");
  });

  it("resolves a report via the shared reports scan dir", async () => {
    const found = await findFileById(ws.engine, "RPT-0001");
    expect(found?.frontmatter.id).toBe("RPT-0001");
  });

  it("returns null for an unknown id", async () => {
    expect(await findFileById(ws.engine, "ADR-PROJ-9999")).toBeNull();
  });

  it("does not find a context doc via the default scan dirs (context is not scanned)", async () => {
    expect(await findFileById(ws.engine, "CONTEXT-GLOSSARY")).toBeNull();
  });

  it("honors explicit scan dirs", async () => {
    // Restricting to proposals/ hides the ADR but exposes the RFC.
    expect(await findFileById(ws.engine, "ADR-PROJ-0001", [proposalsDir])).toBeNull();
    const rfc = await findFileById(ws.engine, "RFC-0001", [proposalsDir]);
    expect(rfc?.frontmatter.id).toBe("RFC-0001");
  });

  it("finds a context doc when its dir is passed explicitly", async () => {
    const found = await findFileById(ws.engine, "CONTEXT-GLOSSARY", [contextDir]);
    expect(found?.frontmatter.id).toBe("CONTEXT-GLOSSARY");
  });
});

describe("type folders come from the configuration", () => {
  it("scans the folder a type block names, not a built-in one", () => {
    const local = new TempWorkspace();
    try {
      const config = presetConfig();
      config.types.adr.folder = "adrs";
      local.writeRaw(join(local.root, "docs-mcp.config.json"), JSON.stringify(config));
      local.reloadConfig();
      local.addInitiative("my-initiative");
      const dirs = getDefaultScanDirs(local.engine);
      expect(dirs).toContain(join(initiativeDir(local.sourceRoot, "my-initiative"), "adrs"));
      expect(dirs).not.toContain(join(initiativeDir(local.sourceRoot, "my-initiative"), "decisions"));
    } finally {
      local.cleanup();
    }
  });
});
