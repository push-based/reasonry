/**
 * Characterization tests for the `documents` feature — store, lookup, mint, scaffold,
 * transition, report, recover.
 *
 * These pin behaviour that EXISTS TODAY rather than behaviour anyone designed. The
 * documents feature reads markdown with hand-rolled regexes (`scanForHighestId`), walks
 * the tree with hand-rolled `readdir` recursion, and splices frontmatter line-by-line
 * (`addSucceededBy`). Every one of those is a candidate for a third-party replacement —
 * tinyglobby for the walkers, remark/mdast for the readers, the `yaml` package for the
 * splicer. A library does the "same" job with different edge-case semantics: it honours
 * skip patterns the hand-rolled scanner ignores, it refuses to read an `id:` out of a
 * fenced code block, it reflows a block list into a flow array. Each of those is a silent
 * corpus-level change. Pinned here, each shows up as one failing assertion naming the
 * exact string that moved.
 *
 * Deliberately complementary to the existing suites, which are NOT re-asserted here:
 *   store.test.ts             — entry mapping, context/plan namespacing, 30s cache, wiki ids
 *   lookup.test.ts            — exact-id match, notFound split, duplicate ids across files
 *   mutations.test.ts         — scaffold/transition/report happy paths, concurrency, shapes A/B/C
 *   recover-initiative.test.ts— refusal, dry-run, tag union, charter prefix, round-trip
 *
 * `// SUSPECTED BUG:` marks a pinned behaviour that looks wrong. Per house convention the
 * behaviour is characterized, not fixed.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { scanForHighestId, withMintLock, isEexist } from "../mint.js";
import { getAllDocuments, getDocumentById } from "../store.js";
import { lookupCore } from "../lookup.js";
import { scaffoldDocument } from "../scaffold.js";
import { transitionStatus } from "../transition.js";
import { reportIssue } from "../report.js";
import { recoverInitiativeManifest } from "../recover.js";
import { parseFrontmatter } from "../../../kernel/md/frontmatter.js";
import { today } from "../../../kernel/utils.js";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";

let ws: TempWorkspace;

beforeEach(() => {
  ws = new TempWorkspace();
});

afterEach(() => {
  ws.cleanup();
});

const DECISION_PATTERN = /^DEC-PROJ-(\d+)/;

/** Read and parse the frontmatter of a file on disk. */
function readFm(absPath: string) {
  return parseFrontmatter(readFileSync(absPath, "utf-8"));
}

/**
 * Write a decision with a hand-authored frontmatter block. `doc()` JSON-encodes every value,
 * so the raw path is the only way to produce the scalar / block-list / unquoted shapes
 * a human editor leaves behind.
 */
function writeRawDoc(relDir: string, fileName: string, frontmatter: string, body = "# body\n"): string {
  return ws.writeRaw(join(ws.sourceRoot, "my-initiative", relDir, fileName), `---\n${frontmatter}---\n\n${body}`);
}

/** Replace the volatile `date:` line so a whole-file golden stays stable across days. */
function withStableDate(content: string): string[] {
  return content.split("\n").map(l => l.replace(/^date: \d{4}-\d{2}-\d{2}$/, "date: <today>"));
}

const delay = (ms: number) =>
  new Promise<void>(r => {
    setTimeout(r, ms);
  });

// ─────────────────────────────────────────────────────────────────────────────
// mint.ts — scanForHighestId
//
// The ID sequence is derived from a filesystem scan, so every quirk of the scanner is
// a quirk of the ID space. There was no direct coverage of this function at all.
// ─────────────────────────────────────────────────────────────────────────────

describe("scanForHighestId", () => {
  it("takes the number from the FILE NAME when the frontmatter carries no matching id", async () => {
    const dir = join(ws.root, "scan-filename");
    ws.writeRaw(join(dir, "DEC-PROJ-0007-seven.md"), "---\ndoc_type: decision\ntitle: Seven\n---\n\n# Seven\n");

    expect(await scanForHighestId(dir, DECISION_PATTERN)).toBe(7);
  });

  it("takes the number from the FRONTMATTER id when the file has been renamed", async () => {
    const dir = join(ws.root, "scan-renamed");
    ws.writeRaw(join(dir, "notes-about-caching.md"), "---\ndoc_type: decision\nid: DEC-PROJ-0012\n---\n\n# Twelve\n");

    expect(await scanForHighestId(dir, DECISION_PATTERN)).toBe(12);
  });

  // The id is read from the parsed frontmatter block, so it is found regardless of key
  // order — including when `id:` is the FIRST frontmatter key.
  it("sees an id written as the FIRST frontmatter key", async () => {
    const dir = join(ws.root, "scan-id-first");
    ws.writeRaw(join(dir, "renamed.md"), "---\nid: DEC-PROJ-0044\ndoc_type: decision\n---\n\n# x\n");

    expect(await scanForHighestId(dir, DECISION_PATTERN)).toBe(44);
  });

  it("takes the max across both sources and across files", async () => {
    const dir = join(ws.root, "scan-max");
    // Name says 0004, frontmatter says 0021 — the higher of the two wins.
    ws.writeRaw(join(dir, "DEC-PROJ-0004-mismatched.md"), "---\ndoc_type: decision\nid: DEC-PROJ-0021\n---\n\n# x\n");
    ws.writeRaw(join(dir, "DEC-PROJ-0009-nine.md"), "---\ndoc_type: decision\nid: DEC-PROJ-0009\n---\n\n# x\n");

    expect(await scanForHighestId(dir, DECISION_PATTERN)).toBe(21);
  });

  it("strips surrounding quotes from a quoted frontmatter id", async () => {
    const dir = join(ws.root, "scan-quoted");
    ws.writeRaw(join(dir, "quoted.md"), '---\ndoc_type: decision\nid: "DEC-PROJ-0005"\n---\n\n# x\n');
    ws.writeRaw(join(dir, "single.md"), "---\ndoc_type: decision\nid: 'DEC-PROJ-0006'\n---\n\n# x\n");

    expect(await scanForHighestId(dir, DECISION_PATTERN)).toBe(6);
  });

  it("recurses into nested subdirectories", async () => {
    const dir = join(ws.root, "scan-nested");
    ws.writeRaw(join(dir, "a", "b", "c", "DEC-PROJ-0033-deep.md"), "---\nid: DEC-PROJ-0033\ntitle: Deep\n---\n\n# x\n");

    expect(await scanForHighestId(dir, DECISION_PATTERN)).toBe(33);
  });

  it("ignores non-.md files even when their name matches the pattern", async () => {
    const dir = join(ws.root, "scan-nonmd");
    ws.writeRaw(join(dir, "DEC-PROJ-0099-backup.md.bak"), "id: DEC-PROJ-0099\n");
    ws.writeRaw(join(dir, "DEC-PROJ-0098-notes.txt"), "id: DEC-PROJ-0098\n");
    ws.writeRaw(join(dir, "DEC-PROJ-0002-real.md"), "---\nid: DEC-PROJ-0002\ntitle: Real\n---\n\n# x\n");

    expect(await scanForHighestId(dir, DECISION_PATTERN)).toBe(2);
  });

  it("returns 0 for a directory that does not exist and for an empty one", async () => {
    expect(await scanForHighestId(join(ws.root, "no-such-dir"), DECISION_PATTERN)).toBe(0);

    const empty = join(ws.root, "scan-empty");
    mkdirSync(empty, { recursive: true });
    expect(await scanForHighestId(empty, DECISION_PATTERN)).toBe(0);
  });

  // The id is read from the parsed frontmatter block only, so an `id:` inside a fenced
  // code block in the body no longer raises the initiative's ID floor.
  it("ignores an `id:` inside a fenced code block in the BODY", async () => {
    const dir = join(ws.root, "scan-body-id");
    ws.writeRaw(
      join(dir, "explainer.md"),
      [
        "---",
        "doc_type: decision",
        "title: Explainer", // note: no frontmatter `id:` key at all
        "---",
        "",
        "# Explainer",
        "",
        "```yaml",
        "name: example",
        "id: DEC-PROJ-0099",
        "```",
        "",
      ].join("\n"),
    );

    expect(await scanForHighestId(dir, DECISION_PATTERN)).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// mint.ts — withMintLock / isEexist
// ─────────────────────────────────────────────────────────────────────────────

describe("withMintLock", () => {
  it("runs queued callbacks strictly one after another, never interleaved", async () => {
    const order: string[] = [];

    const slow = withMintLock(async () => {
      order.push("slow:enter");
      await delay(20);
      order.push("slow:exit");
      return "SLOW";
    });
    // Queued while `slow` is still awaiting — it must not start until slow has exited.
    const fast = withMintLock(async () => {
      order.push("fast:enter");
      order.push("fast:exit");
      return "FAST";
    });

    expect(await slow).toBe("SLOW");
    expect(await fast).toBe("FAST");
    expect(order).toEqual(["slow:enter", "slow:exit", "fast:enter", "fast:exit"]);
  });

  it("a REJECTED callback does not poison the chain for a caller already queued behind it", async () => {
    const order: string[] = [];

    const failing = withMintLock(async () => {
      order.push("failing");
      throw new Error("mint blew up");
    });
    // Queued BEFORE the rejection is observed — the interesting case, because the chain
    // is rewired inside withMintLock rather than by the caller's own catch.
    const after = withMintLock(async () => {
      order.push("after");
      return "still ran";
    });

    await expect(failing).rejects.toThrow("mint blew up");
    expect(await after).toBe("still ran");
    expect(order).toEqual(["failing", "after"]);
  });

  it("propagates the original rejection to its own caller, not a wrapped one", async () => {
    const boom = new Error("EACCES-ish");
    await expect(
      withMintLock(async () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
    // And a later call is unaffected.
    await expect(withMintLock(async () => 42)).resolves.toBe(42);
  });
});

describe("isEexist", () => {
  it("is true only for a code of exactly EEXIST", () => {
    expect(isEexist({ code: "EEXIST" })).toBe(true);
    expect(isEexist({ code: "ENOENT" })).toBe(false);
    expect(isEexist({ code: "eexist" })).toBe(false);
    expect(isEexist(new Error("EEXIST: file already exists"))).toBe(false); // message, not code
  });

  it("is false for null / undefined / a bare string rather than throwing", () => {
    expect(isEexist(null)).toBe(false);
    expect(isEexist(undefined)).toBe(false);
    expect(isEexist("EEXIST")).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// mint.ts ↔ scaffold.ts — where the scan's quirks reach the ID a user gets
// ─────────────────────────────────────────────────────────────────────────────

describe("minting through scaffoldDocument", () => {
  // Every Markdown file in a type folder is a document: a `_template-*.md`
  // holding an id is seen by the store and sets the ID floor like any other.
  it("counts a _template- file like any document", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/_template-decision.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0099",
        title: "Template",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# template",
      { conform: false },
    );

    const docs = await getAllDocuments(ws.engine, true);
    expect(docs.map(d => d.id)).toEqual(["DEC-PROJ-0099"]);
    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "After Template",
    });
    expect(res.id).toBe("DEC-PROJ-0100");
  });

  it("overflows the 4-digit pad rather than wrapping when the sequence passes 9999", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-9999-last.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-9999",
        title: "Last",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# body",
    );

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "Ten Thousand",
    });
    expect(res.id).toBe("DEC-PROJ-10000");
    expect(res.fileName).toBe("DEC-PROJ-10000-ten-thousand.md");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// scaffold.ts — id derivation, placement, and the exact bytes emitted
// ─────────────────────────────────────────────────────────────────────────────

describe("scaffoldDocument id prefixes", () => {
  it("joins each type's ID start and the initiative's prefix", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const decision = await scaffoldDocument(ws.engine, { type: "decision", initiative: "my-initiative", title: "A" });
    const question = await scaffoldDocument(ws.engine, { type: "question", initiative: "my-initiative", title: "B" });
    const evid = await scaffoldDocument(ws.engine, { type: "evidence", initiative: "my-initiative", title: "C" });

    expect([decision.id, question.id, evid.id]).toEqual(["DEC-PROJ-0001", "Q-PROJ-0001", "EVID-PROJ-0001"]);
  });

  it("refuses a folder without a manifest: it is not an initiative", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    rmSync(join(ws.sourceRoot, "my-initiative", "initiative.json"));
    ws.reset();

    await expect(
      scaffoldDocument(ws.engine, { type: "decision", initiative: "my-initiative", title: "No Manifest" }),
    ).rejects.toThrow(/initiative must be one of/);
  });
});

describe("scaffoldDocument placement", () => {
  it("throws naming the missing directory when targetDir does not exist", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const missing = join(ws.sourceRoot, "my-initiative", "decisions", "nowhere");

    await expect(
      scaffoldDocument(ws.engine, {
        type: "decision",
        initiative: "my-initiative",
        title: "Homeless",
        targetDir: missing,
      }),
    ).rejects.toThrow(`Target directory does not exist: ${missing}`);
  });

  it("never descends into a draft/ subdir: a document goes exactly where it is told", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const pending = join(ws.sourceRoot, "my-initiative", "decisions", "pending");
    mkdirSync(join(pending, "draft"), { recursive: true });
    mkdirSync(join(ws.sourceRoot, "my-initiative", "questions", "draft"), { recursive: true });

    const decision = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "Decision",
      targetDir: pending,
    });
    expect(decision.filePath).toBe(join(pending, "DEC-PROJ-0001-decision.md"));

    const question = await scaffoldDocument(ws.engine, {
      type: "question",
      initiative: "my-initiative",
      title: "Question",
    });
    expect(question.filePath).toBe(join(ws.sourceRoot, "my-initiative", "questions", "Q-PROJ-0001-question.md"));
  });
});

describe("scaffoldDocument emitted content", () => {
  it("emits exactly this file for a minimal decision (frontmatter keys, order, blank lines, sections)", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "My Decision",
    });

    expect(withStableDate(res.content)).toEqual([
      "---",
      "doc_type: decision",
      "id: DEC-PROJ-0001",
      'title: "My Decision"',
      'summary: ""',
      "status: draft",
      'initiative: "my-initiative"',
      'owners: ["<team/org>"]',
      "reviewers: []",
      "date: <today>",
      "links: []",
      "---",
      "",
      "# DEC-PROJ-0001: My Decision",
      "",
      "## Context",
      "",
      "## Decision",
      "",
      "## Consequences",
      "",
      "## Alternatives Considered",
      "",
    ]);
    // No `tags:` key at all when no tags were requested — not `tags: []`.
    expect(res.content).not.toContain("tags:");
    expect(res.content).toContain(`date: ${today()}`);
  });

  it("splices the tags line between initiative and owners, and honours explicit owners/reviewers", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x"] });

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "Placed",
      tags: ["topic/x"],
      owners: ["Team Alpha"],
      reviewers: ["Team Beta", "Team Gamma"],
    });

    expect(res.content).toContain(
      'initiative: "my-initiative"\ntags: ["topic/x"]\nowners: ["Team Alpha"]\nreviewers: ["Team Beta","Team Gamma"]\n',
    );
  });

  // SUSPECTED BUG: the legacy domain/layers path substitutes the literal placeholders
  // Whichever legacy half the caller omitted is simply dropped now — no "<domain>" /
  // "<layer>" placeholder that the initiative vocabulary would reject. Only the values
  // actually supplied are emitted.
  it("emits only the tags given, not <domain>/<layer> placeholders", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/x", "layer/api"] });

    const domainOnly = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "D",
      domain: "topic/x",
    });
    expect(domainOnly.content).toContain('tags: ["topic/x"]');

    const layersOnly = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "L",
      layers: ["layer/api"],
    });
    expect(layersOnly.content).toContain('tags: ["layer/api"]');
  });

  it("kebabs punctuation out of the file name while the title round-trips verbatim", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: 'Introduction to "Deep Learning" & AI',
      execute: true,
    });

    expect(res.fileName).toBe("DEC-PROJ-0001-introduction-to-deep-learning-ai.md");
    expect(readFm(res.filePath)!.title).toBe('Introduction to "Deep Learning" & AI');
  });

  // A title with no kebab-able characters yields an empty slug; the file name then falls
  // back to the id alone rather than ending in a bare hyphen (which would collide any two
  // such titles on the same name).
  it("falls back to the id for the file name when the title kebabs to nothing", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const res = await scaffoldDocument(ws.engine, {
      type: "decision",
      initiative: "my-initiative",
      title: "???",
      execute: true,
    });

    expect(res.fileName).toBe("DEC-PROJ-0001.md");
    expect(existsSync(res.filePath)).toBe(true);
    expect(readFm(res.filePath)!.title).toBe("???");
  });

  it("writes byte-for-byte what the preceding dry run previewed", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    const preview = await scaffoldDocument(ws.engine, {
      type: "evidence",
      initiative: "my-initiative",
      title: "Same Bytes",
    });
    const written = await scaffoldDocument(ws.engine, {
      type: "evidence",
      initiative: "my-initiative",
      title: "Same Bytes",
      execute: true,
    });

    expect(written.id).toBe(preview.id);
    expect(readFileSync(written.filePath, "utf-8")).toBe(preview.content);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// store.ts — fields and resolution paths the existing suite does not reach
// ─────────────────────────────────────────────────────────────────────────────

describe("DocumentEntry fields not covered by store.test.ts", () => {
  it("maps succeeded_by / aliases arrays through, and coerces a non-array to []", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-old.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "Old",
      status: "superseded",
      initiative: "my-initiative",
      date: "2026-01-01",
      succeeded_by: ["DEC-PROJ-0002", "DEC-PROJ-0003"],
      aliases: ["the old way", "v1"],
    });
    // A hand-authored bare scalar rather than a list.
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0004-scalar.md",
      "doc_type: decision\nid: DEC-PROJ-0004\ntitle: Scalar\nstatus: superseded\ninitiative: my-initiative\ndate: 2026-01-01\nsucceeded_by: DEC-PROJ-0005\n",
    );

    const docs = await getAllDocuments(ws.engine, true);
    const list = docs.find(d => d.id === "DEC-PROJ-0001")!;
    expect(list.succeeded_by).toEqual(["DEC-PROJ-0002", "DEC-PROJ-0003"]);
    expect(list.aliases).toEqual(["the old way", "v1"]);

    // A scalar is silently dropped rather than wrapped — the successor is invisible here.
    const scalar = docs.find(d => d.id === "DEC-PROJ-0004")!;
    expect(scalar.succeeded_by).toEqual([]);
    expect(scalar.aliases).toEqual([]);
  });

  it("extracts provenance/* into its own field while leaving `tags` complete", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource("my-initiative/evidence/EVID-PROJ-0001-p.md", {
      doc_type: "evidence",
      id: "EVID-PROJ-0001",
      title: "P",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
      // "provenanceX" has no slash — the filter is a prefix test on "provenance/".
      tags: ["topic/x", "provenance/verified", "provenanceX", "provenance/inferred"],
    });

    const entry = (await getAllDocuments(ws.engine, true)).find(d => d.id === "EVID-PROJ-0001")!;
    expect(entry.provenance).toEqual(["provenance/verified", "provenance/inferred"]);
    expect(entry.tags).toEqual(["topic/x", "provenance/verified", "provenanceX", "provenance/inferred"]);
  });

  it("namespaces a charter id the same way it namespaces context/plan", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource("my-initiative/context/charter.md", {
      doc_type: "charter",
      id: "CHARTER",
      title: "Charter",
      status: "active",
      initiative: "my-initiative",
      date: "2026-01-01",
    });

    const docs = await getAllDocuments(ws.engine, true);
    expect(docs.map(d => d.id)).toEqual(["my-initiative/CHARTER"]);
  });

  it("keeps a doc that has a title but no id, giving it the empty-string id", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource("my-initiative/evidence/EVID-untitled.md", { doc_type: "evidence", title: "Has Title Only" });

    const docs = await getAllDocuments(ws.engine, true);
    expect(docs).toHaveLength(1);
    expect(docs[0].id).toBe("");
    expect(docs[0].title).toBe("Has Title Only");
  });
});

describe("wiki scanning skips only the OKF reserved files", () => {
  it("skips the OKF reserved index.md and log.md, and keeps every other page", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    for (const name of ["SCHEMA.md", "index.md", "log.md", "README.md"]) {
      ws.writeWiki(name, { title: name, summary: "s", initiative: "my-initiative" }, "# skip");
    }
    // The skip pattern demands a literal "." right after the word.
    ws.writeWiki("indexes.md", { title: "Indexes", summary: "s", initiative: "my-initiative" }, "# keep");
    ws.writeWiki("rules/naming.md", { title: "Naming", summary: "s", initiative: "my-initiative" }, "# keep");

    const ids = (await getAllDocuments(ws.engine, true)).map(d => d.id).sort();
    expect(ids).toEqual(["wiki/README", "wiki/SCHEMA", "wiki/indexes", "wiki/rules/naming"]);
  });

  it("keeps a _template- file in the wiki and under source/ alike", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeWiki("_template-page.md", { title: "Template", summary: "s", initiative: "my-initiative" }, "# t");
    ws.writeSource(
      "my-initiative/decisions/_template-decision.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Template",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# t",
      { conform: false },
    );

    const ids = (await getAllDocuments(ws.engine, true)).map(d => d.id);
    expect(ids).toEqual(["DEC-PROJ-0001", "wiki/_template-page"]);
  });
});

describe("getDocumentById resolution order and fallback scope", () => {
  it("prefers an exact id over a namespaced suffix match", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    // Namespaced to "my-initiative/CONTEXT-ARCH".
    ws.writeSource("my-initiative/context/CONTEXT-ARCH.md", {
      doc_type: "context",
      id: "CONTEXT-ARCH",
      title: "Namespaced",
      status: "active",
      initiative: "my-initiative",
      date: "2026-01-01",
    });
    // Not a per-initiative type, so its id stays bare and collides with the suffix.
    ws.writeSource("my-initiative/evidence/EVID-PROJ-0001-e.md", {
      doc_type: "evidence",
      id: "CONTEXT-ARCH",
      title: "Exact",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
    });

    await getAllDocuments(ws.engine, true);
    const hit = (await getDocumentById(ws.engine, "CONTEXT-ARCH"))!;
    expect(hit.title).toBe("Exact");
    expect(hit.doc_type).toBe("evidence");
    // The namespaced one is still reachable by its full id.
    expect((await getDocumentById(ws.engine, "my-initiative/CONTEXT-ARCH"))!.title).toBe("Namespaced");
  });

  // The disk fallback scans the same directories as the cache (context/ and plan/ too), so
  // a freshly written context or plan doc resolves through the fallback regardless of the
  // 30-second cache age.
  it("finds a fresh evidence AND a fresh context doc through the disk fallback", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    await getAllDocuments(ws.engine, true); // cache built while both files are still absent

    ws.writeSource("my-initiative/evidence/EVID-PROJ-0001-e.md", {
      doc_type: "evidence",
      id: "EVID-PROJ-0001",
      title: "Fresh Evidence",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
    });
    ws.writeSource("my-initiative/context/CONTEXT-NEW.md", {
      doc_type: "context",
      id: "CONTEXT-NEW",
      title: "Fresh Context",
      status: "active",
      initiative: "my-initiative",
      date: "2026-01-01",
    });

    expect((await getDocumentById(ws.engine, "EVID-PROJ-0001"))!.title).toBe("Fresh Evidence");
    expect((await getDocumentById(ws.engine, "CONTEXT-NEW"))!.title).toBe("Fresh Context");
    expect(await getDocumentById(ws.engine, "my-initiative/CONTEXT-NEW")).toBeNull();

    // A cache refresh makes the very same file resolve.
    await getAllDocuments(ws.engine, true);
    expect((await getDocumentById(ws.engine, "CONTEXT-NEW"))!.id).toBe("my-initiative/CONTEXT-NEW");
  });

  it("returns the entry BUILT FROM DISK on the fallback path, with a bare (un-namespaced) id", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    await getAllDocuments(ws.engine, true);
    // reports/ is a default scan dir, so the fallback reaches it.
    ws.writeReport(
      "RPT-0001-x.md",
      {
        doc_type: "report",
        id: "RPT-0001",
        title: "Late Report",
        status: "open",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# r",
    );

    const hit = (await getDocumentById(ws.engine, "RPT-0001"))!;
    expect(hit.id).toBe("RPT-0001");
    expect(hit.title).toBe("Late Report");
    // It is NOT added to the cache — the next cached read still does not know it.
    expect((await getAllDocuments(ws.engine)).map(d => d.id)).toEqual([]);
  });
});

// getAllDocuments hands back a copy of the cache, so a caller that sorts, splices or
// pushes the returned array cannot corrupt a later reader within the 30-second window.
describe("getAllDocuments cache isolation", () => {
  it("hands out a copy, so a caller's in-place mutation does not leak to the next caller", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-a.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "A",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
    });

    const first = await getAllDocuments(ws.engine, true);
    expect(first.map(d => d.id)).toEqual(["DEC-PROJ-0001"]);

    first.length = 0; // a caller "filters in place"

    const second = await getAllDocuments(ws.engine);
    expect(second).not.toBe(first); // a fresh copy, not the same object
    expect(second.map(d => d.id)).toEqual(["DEC-PROJ-0001"]);

    // A forced rebuild is likewise unaffected.
    expect((await getAllDocuments(ws.engine, true)).map(d => d.id)).toEqual(["DEC-PROJ-0001"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// lookup.ts — scan surface and input handling
// ─────────────────────────────────────────────────────────────────────────────

describe("lookupCore scan surface", () => {
  beforeEach(() => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-x.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "First",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
    });
  });

  it("reaches an out-of-tree directory only when it is passed via opts.dirs", async () => {
    const archive = join(ws.root, "archive");
    ws.writeRaw(
      join(archive, "OLD-0001.md"),
      "---\ndoc_type: decision\nid: OLD-0001\ntitle: Retired\nstatus: archived\ninitiative: my-initiative\n---\n\n# old\n",
    );

    expect((await lookupCore(ws.engine, ["OLD-0001"])).notFound).toEqual(["OLD-0001"]);

    const withDir = await lookupCore(ws.engine, ["OLD-0001"], { dirs: [archive] });
    expect(withDir.notFound).toEqual([]);
    expect(withDir.found).toHaveLength(1);
    expect(withDir.found[0].file).toBe(join("archive", "OLD-0001.md"));
    expect(withDir.found[0].title).toBe("Retired");
  });

  it("dedupes by file path, so re-passing a default scan dir yields one result", async () => {
    const decisions = join(ws.sourceRoot, "my-initiative", "decisions");

    const res = await lookupCore(ws.engine, ["DEC-PROJ-0001"], { dirs: [decisions, decisions] });
    expect(res.found).toHaveLength(1);
    expect(res.found[0].file).toBe(join("source", "initiatives", "my-initiative", "decisions", "DEC-PROJ-0001-x.md"));
  });

  it("resolves an id whatever the name of the file that holds it", async () => {
    ws.writeSource(
      "my-initiative/decisions/_template-decision.md",
      {
        doc_type: "decision",
        id: "TPL-0001",
        title: "Template",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# t",
      { conform: false },
    );
    ws.writeSource(
      "my-initiative/decisions/AUDIT-2026.md",
      {
        doc_type: "decision",
        id: "AUD-0001",
        title: "Audit",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# a",
      { conform: false },
    );

    const res = await lookupCore(ws.engine, ["TPL-0001", "AUD-0001", "DEC-PROJ-0001"]);
    expect(res.found.map(d => d.id)).toEqual(["TPL-0001", "AUD-0001", "DEC-PROJ-0001"]);
    expect(res.notFound).toEqual([]);
  });

  it("emits one result per REQUESTED id, so a repeated id is returned twice", async () => {
    const res = await lookupCore(ws.engine, ["DEC-PROJ-0001", "DEC-PROJ-0001", "GHOST", "GHOST"]);
    expect(res.found.map(d => d.id)).toEqual(["DEC-PROJ-0001", "DEC-PROJ-0001"]);
    expect(res.notFound).toEqual(["GHOST", "GHOST"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// transition.ts — addSucceededBy shapes and splice positions
//
// mutations.test.ts covers shapes A (key absent), B (flow array) and C (block list) and
// the already-present no-op on B. What is pinned here is shape D, the no-op on C, the
// exact line the splice lands on, and the indentation rule.
// ─────────────────────────────────────────────────────────────────────────────

describe("addSucceededBy — shape D and splice positions", () => {
  const SUPERSEDED = () => join(ws.sourceRoot, "my-initiative", "decisions", "DEC-PROJ-0001-old.md");

  async function supersede(succeededBy: string[]) {
    return transitionStatus(ws.engine, {
      id: "DEC-PROJ-0001",
      toStatus: "superseded",
      succeededBy,
      execute: true,
    });
  }

  beforeEach(() => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
  });

  it("shape D: normalizes an UNQUOTED bare scalar into a two-element flow array", async () => {
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0001-old.md",
      "doc_type: decision\nid: DEC-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\nsucceeded_by: DEC-PROJ-0009\n",
    );

    await supersede(["DEC-PROJ-0002"]);

    expect(readFileSync(SUPERSEDED(), "utf-8")).toContain('succeeded_by: ["DEC-PROJ-0009", "DEC-PROJ-0002"]');
  });

  it("shape D: strips the quotes off a QUOTED scalar rather than nesting them", async () => {
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0001-old.md",
      'doc_type: decision\nid: DEC-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\nsucceeded_by: "DEC-PROJ-0009"\n',
    );

    await supersede(["DEC-PROJ-0002"]);

    const moved = readFileSync(SUPERSEDED(), "utf-8");
    expect(moved).toContain('succeeded_by: ["DEC-PROJ-0009", "DEC-PROJ-0002"]');
    expect(readFm(SUPERSEDED())!.succeeded_by).toEqual(["DEC-PROJ-0009", "DEC-PROJ-0002"]);
  });

  it("shape D: reports no change when the scalar already names the successor", async () => {
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0001-old.md",
      "doc_type: decision\nid: DEC-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\nsucceeded_by: DEC-PROJ-0002\n",
    );

    const res = await supersede(["DEC-PROJ-0002"]);

    const moved = readFileSync(SUPERSEDED(), "utf-8");
    expect(moved).toContain("succeeded_by: DEC-PROJ-0002"); // left as the scalar it was
    expect(moved).not.toContain("succeeded_by: [");
    expect(res.actions.map(a => a.description)).toContain('succeeded_by already lists "DEC-PROJ-0002" — no change');
    expect(moved).not.toContain("⚠️");
  });

  it("shape C: reports no change when the block list already names the successor", async () => {
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0001-old.md",
      'doc_type: decision\nid: DEC-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nsucceeded_by:\n  - "DEC-PROJ-0002"\nlinks: []\n',
    );

    const res = await supersede(["DEC-PROJ-0002"]);

    const moved = readFileSync(SUPERSEDED(), "utf-8");
    expect(moved.match(/DEC-PROJ-0002/g)).toHaveLength(1);
    expect(res.actions.map(a => a.description)).toContain('succeeded_by already lists "DEC-PROJ-0002" — no change');
  });

  it("shape C: reuses the existing indentation and stops at the next frontmatter key", async () => {
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0001-old.md",
      'doc_type: decision\nid: DEC-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nsucceeded_by:\n    - "DEC-PROJ-0009"\nlinks: []\n',
    );

    await supersede(["DEC-PROJ-0002"]);

    // Four-space indent preserved, and the new item lands BEFORE `links:`, not after it.
    expect(readFileSync(SUPERSEDED(), "utf-8")).toContain('    - "DEC-PROJ-0009"\n    - "DEC-PROJ-0002"\nlinks: []\n');
  });

  it("shape A: splices the new key immediately after the status line", async () => {
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0001-old.md",
      "doc_type: decision\nid: DEC-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n",
    );

    await supersede(["DEC-PROJ-0002"]);

    expect(readFileSync(SUPERSEDED(), "utf-8")).toContain(
      'status: superseded\nsucceeded_by: ["DEC-PROJ-0002"]\ninitiative: my-initiative\n',
    );
  });

  it("shape A: falls back to the LAST frontmatter line when there is no status key", async () => {
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0001-old.md",
      "doc_type: decision\nid: DEC-PROJ-0001\ntitle: Old\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n",
    );

    const res = await supersede(["DEC-PROJ-0002"]);

    expect(res.fromStatus).toBe("unknown");
    expect(readFileSync(SUPERSEDED(), "utf-8")).toContain('links: []\nsucceeded_by: ["DEC-PROJ-0002"]\n---\n');
  });

  it("drops empty-string successors before deciding anything", async () => {
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0001-old.md",
      "doc_type: decision\nid: DEC-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n",
    );

    const res = await supersede(["", "DEC-PROJ-0002", ""]);

    expect(readFileSync(SUPERSEDED(), "utf-8")).toContain('succeeded_by: ["DEC-PROJ-0002"]');
    expect(res.actions.map(a => a.description)).toEqual([
      `Update frontmatter: status → superseded, date → ${today()}`,
      'Add succeeded_by: "DEC-PROJ-0002"',
      "Add deprecation notice after frontmatter",
    ]);
  });

  it("ignores succeededBy entirely for a non-superseded target status", async () => {
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0001-old.md",
      "doc_type: decision\nid: DEC-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n",
    );

    const res = await transitionStatus(ws.engine, {
      id: "DEC-PROJ-0001",
      toStatus: "rejected",
      succeededBy: ["DEC-PROJ-0002"],
      execute: true,
    });

    const moved = readFileSync(join(ws.sourceRoot, "my-initiative", "decisions", "DEC-PROJ-0001-old.md"), "utf-8");
    expect(moved).not.toContain("succeeded_by");
    expect(moved).not.toContain("⚠️");
    expect(res.actions.map(a => a.description).filter(d => d.includes("succeeded_by"))).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// transition.ts — status rewrite reach and placement
// ─────────────────────────────────────────────────────────────────────────────

describe("transitionStatus rewrite reach and placement", () => {
  it("rewrites the date to today, reports the exact action strings, and writes no changelog", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const path = ws.writeSource("my-initiative/decisions/DEC-PROJ-0001-a.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "A",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
      links: [],
    });
    const changelog = ws.writeRaw(join(ws.sourceRoot, "my-initiative", "changelog.md"), "# Changelog\n");

    const res = await transitionStatus(ws.engine, { id: "DEC-PROJ-0001", toStatus: "accepted", execute: true });

    expect(res.actions.map(a => a.description)).toEqual([`Update frontmatter: status → accepted, date → ${today()}`]);
    expect(readFileSync(changelog, "utf-8")).toBe("# Changelog\n");
    expect(res.filePath).toBe(res.newFilePath);
    expect(readFm(path)!.date).toBe(today());
  });

  // updateStatus rewrites status/date only inside the frontmatter block. When the
  // frontmatter carries no `status` key, a `status:` line in the body is left untouched.
  it("leaves a body line alone when the frontmatter carries no status key", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    writeRawDoc(
      "decisions",
      "DEC-PROJ-0001-a.md",
      "doc_type: decision\nid: DEC-PROJ-0001\ntitle: A\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n",
      "# body\n\nstatus: legacy\n",
    );

    const res = await transitionStatus(ws.engine, {
      id: "DEC-PROJ-0001",
      toStatus: "rejected",
      execute: true,
    });

    expect(res.fromStatus).toBe("unknown");
    const moved = readFileSync(join(ws.sourceRoot, "my-initiative", "decisions", "DEC-PROJ-0001-a.md"), "utf-8");
    expect(readFm(join(ws.sourceRoot, "my-initiative", "decisions", "DEC-PROJ-0001-a.md"))!.status).toBeUndefined();
    expect(moved).toContain("# body\n\nstatus: legacy\n");
  });

  it("leaves a decision that lives under questions/ where it is", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource("my-initiative/questions/DEC-PROJ-0001-misfiled.md", {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "Misfiled",
      status: "draft",
      initiative: "my-initiative",
      date: "2026-01-01",
      links: [],
    });

    const res = await transitionStatus(ws.engine, {
      id: "DEC-PROJ-0001",
      toStatus: "accepted",
      execute: true,
    });

    expect(res.newFilePath).toBe(
      join("source", "initiatives", "my-initiative", "questions", "DEC-PROJ-0001-misfiled.md"),
    );
    expect(existsSync(join(ws.sourceRoot, "my-initiative", "questions", "accepted"))).toBe(false);
  });

  it("leaves a document that lives outside any initiative tree where it is", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    const path = ws.writeReport(
      "DEC-PROJ-0001-stray.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Stray",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# body",
    );

    const res = await transitionStatus(ws.engine, { id: "DEC-PROJ-0001", toStatus: "accepted", execute: true });

    expect(res.actions.map(a => a.description)).toEqual([`Update frontmatter: status → accepted, date → ${today()}`]);
    expect(existsSync(path)).toBe(true);
    expect(readFm(path)!.status).toBe("accepted");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// report.ts — initiative resolution, ordering, and the exact bytes emitted
// ─────────────────────────────────────────────────────────────────────────────

describe("reportIssue", () => {
  function seedDecision(id: string, initiative: string | null, title: string): void {
    const fm: Record<string, unknown> = {
      doc_type: "decision",
      id,
      title,
      status: "accepted",
      date: "2026-01-01",
    };
    if (initiative) fm.initiative = initiative;
    ws.writeSource(`my-initiative/decisions/${id}-${title.toLowerCase()}.md`, fm, "# body");
  }

  it("emits exactly this file for a minimal drift report", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    seedDecision("DEC-PROJ-0001", "my-initiative", "X");

    const res = await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["DEC-PROJ-0001"],
      description: "Docs drifted.",
    });

    expect(withStableDate(res.content)).toEqual([
      "---",
      "doc_type: report",
      "id: RPT-0001",
      'title: "Drift Report: DEC-PROJ-0001"',
      "report_type: drift",
      "status: open",
      "date: <today>",
      'reporter: "unknown"',
      'initiative: "my-initiative"',
      "related_sources:",
      "  - DEC-PROJ-0001",
      "---",
      "",
      "# Drift Report: DEC-PROJ-0001",
      "",
      "## Observation",
      "",
      "Docs drifted.",
      "",
      "## Resolution",
      "",
      "<Pending — to be filled when this report is resolved.>",
      "",
    ]);
  });

  it("keeps related_sources in the order given and titles from the FIRST one", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    seedDecision("DEC-PROJ-0001", "my-initiative", "X");
    seedDecision("DEC-PROJ-0002", "my-initiative", "Y");

    const res = await reportIssue(ws.engine, {
      type: "missing-evidence",
      related_sources: ["DEC-PROJ-0002", "DEC-PROJ-0001"],
      description: "d",
    });

    expect(res.content).toContain("related_sources:\n  - DEC-PROJ-0002\n  - DEC-PROJ-0001\n---");
    expect(res.content).toContain('title: "Missing Evidence Report: DEC-PROJ-0002"');
    expect(res.path).toBe(join("source", "reports", "RPT-0001-dec-proj-0002-missing-evidence.md"));
  });

  it("ignores sources with no initiative field when picking the report's initiative", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    seedDecision("DEC-PROJ-0001", "my-initiative", "X");
    seedDecision("DEC-PROJ-0002", null, "Y"); // no `initiative:` key at all

    const res = await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["DEC-PROJ-0001", "DEC-PROJ-0002"],
      description: "d",
    });

    // The empty value is filtered out, so the set has one member → not cross-initiative.
    expect(res.content).toContain('initiative: "my-initiative"');
  });

  it("labels the report cross-initiative when NO source declares an initiative", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    seedDecision("DEC-PROJ-0001", null, "X");

    const res = await reportIssue(ws.engine, { type: "drift", related_sources: ["DEC-PROJ-0001"], description: "d" });

    expect(res.content).toContain('initiative: "cross-initiative"');
  });

  it("places the Context section between Observation and Resolution when context is given", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    seedDecision("DEC-PROJ-0001", "my-initiative", "X");

    const res = await reportIssue(ws.engine, {
      type: "contradiction",
      related_sources: ["DEC-PROJ-0001"],
      description: "Observed.",
      context: "Background.",
    });

    // The context block is spliced in as its own paragraph, keeping one blank line on
    // each side — the same spacing the section-less form leaves behind.
    expect(res.content).toContain("## Observation\n\nObserved.\n\n## Context\n\nBackground.\n\n## Resolution\n");
  });

  // SUSPECTED BUG: reportIssueCore mkdir's the reports directory before it branches on
  // `execute`, so a dry run touches the filesystem. Every other dry run in this feature
  // is read-only, and that is the contract callers rely on when they preview.
  it("leaves source/reports/ untouched during a DRY RUN", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    seedDecision("DEC-PROJ-0001", "my-initiative", "X");
    const reportsDir = join(ws.root, "source", "reports");
    rmSync(reportsDir, { recursive: true, force: true });
    expect(existsSync(reportsDir)).toBe(false);

    const res = await reportIssue(ws.engine, { type: "drift", related_sources: ["DEC-PROJ-0001"], description: "d" });

    expect(res.executed).toBe(false);
    expect(existsSync(reportsDir)).toBe(false);
    expect(existsSync(join(reportsDir, "RPT-0001-dec-proj-0001-drift.md"))).toBe(false);
  });

  it("names every unresolved source in one INVALID_SOURCE_ID error", async () => {
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    seedDecision("DEC-PROJ-0001", "my-initiative", "X");

    await expect(
      reportIssue(ws.engine, {
        type: "drift",
        related_sources: ["GHOST-1", "DEC-PROJ-0001", "GHOST-2"],
        description: "d",
      }),
    ).rejects.toThrow("INVALID_SOURCE_ID: The following IDs do not resolve to existing documents: GHOST-1, GHOST-2");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// recover.ts — what the tag inference can and cannot see, and the exact JSON
// ─────────────────────────────────────────────────────────────────────────────

describe("recoverInitiativeManifest inference scope", () => {
  /** addInitiative writes a valid manifest; remove it to reach the "absent" state. */
  function makeAbsent(slug: string): void {
    ws.addInitiative(slug);
    rmSync(join(ws.sourceRoot, slug, "initiative.json"));
    ws.reset();
  }

  // The scan covers the same directories the store indexes — decisions/questions/evidence
  // AND context/ and plan/ — so a tag on a context or plan document is no longer dropped
  // from the recovered vocabulary, matching the docstring's promise.
  it("sees tags across decisions/questions/evidence and context/ and plan/", async () => {
    makeAbsent("my-initiative");
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-a.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/alpha"],
      },
      "# body",
    );
    ws.writeSource(
      "my-initiative/context/charter.md",
      {
        doc_type: "charter",
        id: "CHARTER",
        title: "Charter",
        status: "active",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/charter-only"],
      },
      "# Charter",
    );
    ws.writeSource(
      "my-initiative/plan/PLAN-Q1.md",
      {
        doc_type: "plan",
        id: "PLAN-Q1",
        title: "Q1",
        status: "active",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/plan-only"],
      },
      "# Plan",
    );
    ws.reset();

    const res = await recoverInitiativeManifest(ws.engine, {
      slug: "my-initiative",
      domain: "d",
      prefix: "PROJ",
      execute: false,
    });

    expect(res.inferredTags).toEqual(["topic/alpha", "topic/charter-only", "topic/plan-only"]);
    expect(res.documentsScanned).toBe(3);
  });

  it("counts every document and skips files with no frontmatter", async () => {
    makeAbsent("my-initiative");
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-a.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/alpha"],
      },
      "# body",
    );
    ws.writeSource(
      "my-initiative/decisions/_template-decision.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0000",
        title: "T",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/template-placeholder"],
      },
      "# t",
      { conform: false },
    );
    ws.writeRaw(join(ws.sourceRoot, "my-initiative", "evidence", "plain.md"), "# Just prose, no frontmatter\n");
    ws.reset();

    const res = await recoverInitiativeManifest(ws.engine, {
      slug: "my-initiative",
      domain: "d",
      prefix: "PROJ",
      execute: false,
    });

    expect(res.inferredTags).toEqual(["topic/alpha", "topic/template-placeholder"]);
    expect(res.documentsScanned).toBe(2);
  });

  it("drops non-string entries from a tags array", async () => {
    makeAbsent("my-initiative");
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-a.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/alpha", 42, true],
      },
      "# body",
    );
    ws.reset();

    const res = await recoverInitiativeManifest(ws.engine, {
      slug: "my-initiative",
      domain: "d",
      prefix: "PROJ",
      execute: false,
    });
    expect(res.inferredTags).toEqual(["topic/alpha"]);
  });

  it("serializes exactly this JSON — key order, 2-space indent, trailing newline", async () => {
    makeAbsent("my-initiative");
    ws.writeSource(
      "my-initiative/context/charter.md",
      {
        doc_type: "charter",
        id: "CHARTER",
        title: "Charter",
        adr_prefix: "ADR-RECOV",
      },
      "# Charter",
    );
    ws.writeSource(
      "my-initiative/decisions/DEC-RECOV-0001-a.md",
      {
        doc_type: "decision",
        id: "DEC-RECOV-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/beta", "topic/alpha"],
      },
      "# body",
    );
    ws.reset();

    const res = await recoverInitiativeManifest(ws.engine, { slug: "my-initiative", domain: "d", execute: false });

    expect(res.content).toBe(
      '{\n  "prefix": "RECOV",\n  "domain": "d",\n  "tags": [\n    "topic/alpha",\n    "topic/beta"\n  ],\n  "recommends": []\n}\n',
    );
    expect(res.path).toBe(join("source", "initiatives", "my-initiative", "initiative.json"));
  });

  it("serializes an empty vocabulary as `tags: []`", async () => {
    makeAbsent("my-initiative");

    const res = await recoverInitiativeManifest(ws.engine, {
      slug: "my-initiative",
      domain: "d",
      prefix: "PROJ",
      execute: false,
    });

    expect(res.content).toBe('{\n  "prefix": "PROJ",\n  "domain": "d",\n  "tags": [],\n  "recommends": []\n}\n');
    expect(res.prefixSource).toBe("argument");
    expect(res.documentsScanned).toBe(0);
  });

  it("names every known slug in the unknown-initiative error", async () => {
    ws.addInitiative("alpha-initiative");
    ws.addInitiative("beta-initiative");

    await expect(recoverInitiativeManifest(ws.engine, { slug: "ghost", domain: "d", execute: false })).rejects.toThrow(
      'Unknown initiative "ghost". Known: alpha-initiative, beta-initiative',
    );
  });

  it("drops the document cache on execute, so the next read sees the recovered tree", async () => {
    makeAbsent("my-initiative");
    await getAllDocuments(ws.engine, true); // cache built while the tree is empty
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-a.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/alpha"],
      },
      "# body",
    );
    expect((await getAllDocuments(ws.engine)).map(d => d.id)).toEqual([]); // still the stale cache

    await recoverInitiativeManifest(ws.engine, { slug: "my-initiative", domain: "d", prefix: "PROJ", execute: true });

    expect((await getAllDocuments(ws.engine)).map(d => d.id)).toEqual(["DEC-PROJ-0001"]);
  });
});
