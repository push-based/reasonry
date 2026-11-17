import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { join } from "node:path";
import { TempWorkspace, presetConfig } from "@push-based/wikiphant-test-utils";
import { initiativeDir } from "../../config/layout.js";
import { allTypeFolders } from "../../config/types.js";
import {
  getInitiativeSlugs,
  getInitiativeDirs,
  getSourceDirs,
  dirExists,
  fileExists,
  collectFiles,
  walkMarkdown,
  findFileById,
} from "../walk.js";

// walk.ts mixes two flavors of function: engine-driven ones (getInitiativeSlugs /
// getInitiativeDirs / getSourceDirs read the engine's roots) and explicit-path
// ones (collectFiles / walkMarkdown take dirs). We build one read-only fixture
// workspace and exercise both against it.

let ws: TempWorkspace;
let decisionsDir: string;
let questionsDir: string;
let contextDir: string;
let decision0001Path: string;

beforeAll(() => {
  ws = new TempWorkspace();
  ws.addInitiative("my-initiative", {
    prefix: "PROJ",
    tags: ["topic/x", "kind/decision"],
    recommends: ["summary"],
  });
  ws.addInitiative("other-initiative", {
    prefix: "OPS",
    tags: ["topic/y"],
    recommends: ["summary"],
  });

  // Accepted decision (nested subdir → exercises recursion).
  decision0001Path = ws.writeSource(
    "my-initiative/decisions/DEC-PROJ-0001-alpha.md",
    {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "Alpha decision",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-07-08",
      tags: ["topic/x", "kind/decision"],
    },
    "Decision body alpha",
  );
  // Draft decision in a sibling subdir.
  ws.writeSource(
    "my-initiative/decisions/DEC-PROJ-0002-beta.md",
    {
      doc_type: "decision",
      id: "DEC-PROJ-0002",
      title: "Beta decision",
      status: "draft",
      initiative: "my-initiative",
      date: "2026-07-08",
      tags: ["topic/x"],
    },
    "Decision body beta",
  );

  // Proposal (Open question) + a markdown file with NO frontmatter (must be skipped by walkMarkdown).
  ws.writeSource(
    "my-initiative/questions/Q-0001-gamma.md",
    {
      doc_type: "question",
      id: "Q-0001",
      title: "Gamma proposal",
      status: "proposed",
      initiative: "my-initiative",
      date: "2026-07-08",
      tags: ["topic/x"],
    },
    "Proposal body gamma",
  );
  ws.writeRaw(join(questionsRoot(), "notes.md"), "Just plain notes, no frontmatter here.\n");

  // Context doc in context/, a type folder like any other.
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
  questionsDir = questionsRoot();
  contextDir = join(initiativeDir(ws.sourceRoot, "my-initiative"), "context");
});

function decisionsRoot(): string {
  return join(ws.sourceRoot, "my-initiative", "decisions");
}
function questionsRoot(): string {
  return join(ws.sourceRoot, "my-initiative", "questions");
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

describe("getSourceDirs", () => {
  it("yields every type folder for every initiative plus the shared reports dir", () => {
    const dirs = getSourceDirs(ws.engine);
    const folders = allTypeFolders(ws.engine.config);
    expect(folders).toEqual(["decisions", "questions", "evidence", "context", "plan"]);
    // 2 initiatives * 5 type folders + 1 reports dir
    expect(dirs.length).toBe(2 * folders.length + 1);
    for (const sub of folders) {
      expect(dirs).toContain(join(initiativeDir(ws.sourceRoot, "my-initiative"), sub));
      expect(dirs).toContain(join(initiativeDir(ws.sourceRoot, "other-initiative"), sub));
    }
    expect(dirs).toContain(ws.engine.reportsRoot);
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
    expect(await dirExists(decision0001Path)).toBe(false);
  });
});

describe("fileExists", () => {
  it("is true for an existing file", async () => {
    expect(await fileExists(decision0001Path)).toBe(true);
  });
  it("is false for a directory", async () => {
    expect(await fileExists(decisionsDir)).toBe(false);
  });
  it("is false for a missing path", async () => {
    expect(await fileExists(join(decisionsDir, "ghost.md"))).toBe(false);
  });
});

describe("collectFiles", () => {
  it("recursively collects markdown", async () => {
    const files = await collectFiles(decisionsDir);
    expect(files.length).toBe(2);
    expect(files.some(f => f.endsWith("DEC-PROJ-0001-alpha.md"))).toBe(true);
    expect(files.some(f => f.endsWith("DEC-PROJ-0002-beta.md"))).toBe(true);
  });

  it("returns an empty array for a non-existent directory", async () => {
    expect(await collectFiles(join(ws.sourceRoot, "nope"))).toEqual([]);
  });

  it("honors a skip pattern", async () => {
    const files = await collectFiles(decisionsDir, /alpha/);
    expect(files.some(f => f.endsWith("DEC-PROJ-0001-alpha.md"))).toBe(false);
    expect(files.some(f => f.endsWith("DEC-PROJ-0002-beta.md"))).toBe(true);
    expect(files.length).toBe(1);
  });
});

describe("walkMarkdown", () => {
  it("parses markdown docs into ParsedDocument entries", async () => {
    const docs = await walkMarkdown([decisionsDir]);
    expect(docs.length).toBe(2);
    const ids = docs.map(d => d.frontmatter.id).sort();
    expect(ids).toEqual(["DEC-PROJ-0001", "DEC-PROJ-0002"]);
    const alpha = docs.find(d => d.frontmatter.id === "DEC-PROJ-0001")!;
    expect(alpha.path).toBe(decision0001Path);
    expect(alpha.body).toContain("Decision body alpha");
    expect(alpha.raw.startsWith("---")).toBe(true);
  });

  it("skips markdown files without frontmatter", async () => {
    const docs = await walkMarkdown([questionsDir]);
    // questions/ holds Q-0001 (valid) + notes.md (no frontmatter → skipped)
    expect(docs.length).toBe(1);
    expect(docs[0].frontmatter.id).toBe("Q-0001");
  });

  it("applies an optional path filter", async () => {
    const docs = await walkMarkdown([decisionsDir], p => p.includes("0001"));
    expect(docs.length).toBe(1);
    expect(docs[0].frontmatter.id).toBe("DEC-PROJ-0001");
  });

  it("silently skips directories that do not exist", async () => {
    const docs = await walkMarkdown([join(ws.sourceRoot, "ghost-dir")]);
    expect(docs).toEqual([]);
  });

  it("aggregates across multiple directories", async () => {
    const docs = await walkMarkdown([decisionsDir, questionsDir]);
    expect(docs.map(d => d.frontmatter.id).sort()).toEqual(["DEC-PROJ-0001", "DEC-PROJ-0002", "Q-0001"]);
  });
});

describe("findFileById", () => {
  it("resolves a decision by exact id across the default scan dirs", async () => {
    const found = await findFileById(ws.engine, "DEC-PROJ-0001");
    expect(found).not.toBeNull();
    expect(found!.frontmatter.id).toBe("DEC-PROJ-0001");
    expect(found!.path).toBe(decision0001Path);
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
    expect(await findFileById(ws.engine, "DEC-PROJ-9999")).toBeNull();
  });

  it("finds a context doc, because context/ is a type folder", async () => {
    expect((await findFileById(ws.engine, "CONTEXT-GLOSSARY"))?.frontmatter.id).toBe("CONTEXT-GLOSSARY");
  });

  it("honors explicit scan dirs", async () => {
    // Restricting to questions/ hides the decision but exposes the open question.
    expect(await findFileById(ws.engine, "DEC-PROJ-0001", [questionsDir])).toBeNull();
    const question = await findFileById(ws.engine, "Q-0001", [questionsDir]);
    expect(question?.frontmatter.id).toBe("Q-0001");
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
      config.types.decision.folder = "records";
      local.writeRaw(join(local.root, "wikiphant.config.json"), JSON.stringify(config));
      local.reloadConfig();
      local.addInitiative("my-initiative");
      const dirs = getSourceDirs(local.engine);
      expect(dirs).toContain(join(initiativeDir(local.sourceRoot, "my-initiative"), "records"));
      expect(dirs).not.toContain(join(initiativeDir(local.sourceRoot, "my-initiative"), "decisions"));
    } finally {
      local.cleanup();
    }
  });
});
