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
import { TempWorkspace } from "@docs-mcp/test-utils";

let ws: TempWorkspace;

beforeEach(() => {
  ws = new TempWorkspace();
});

afterEach(() => {
  ws.cleanup();
});

const ADR_PATTERN = /^ADR-PROJ-(\d+)/;

/** Read and parse the frontmatter of a file on disk. */
function readFm(absPath: string) {
  return parseFrontmatter(readFileSync(absPath, "utf-8"));
}

/**
 * Write an ADR with a hand-authored frontmatter block. `doc()` JSON-encodes every value,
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
    ws.writeRaw(join(dir, "ADR-PROJ-0007-seven.md"), "---\ndoc_type: adr\ntitle: Seven\n---\n\n# Seven\n");

    expect(await scanForHighestId(dir, ADR_PATTERN)).toBe(7);
  });

  it("takes the number from the FRONTMATTER id when the file has been renamed", async () => {
    const dir = join(ws.root, "scan-renamed");
    ws.writeRaw(join(dir, "notes-about-caching.md"), "---\ndoc_type: adr\nid: ADR-PROJ-0012\n---\n\n# Twelve\n");

    expect(await scanForHighestId(dir, ADR_PATTERN)).toBe(12);
  });

  // The id is read from the parsed frontmatter block, so it is found regardless of key
  // order — including when `id:` is the FIRST frontmatter key.
  it("sees an id written as the FIRST frontmatter key", async () => {
    const dir = join(ws.root, "scan-id-first");
    ws.writeRaw(join(dir, "renamed.md"), "---\nid: ADR-PROJ-0044\ndoc_type: adr\n---\n\n# x\n");

    expect(await scanForHighestId(dir, ADR_PATTERN)).toBe(44);
  });

  it("takes the max across both sources and across files", async () => {
    const dir = join(ws.root, "scan-max");
    // Name says 0004, frontmatter says 0021 — the higher of the two wins.
    ws.writeRaw(join(dir, "ADR-PROJ-0004-mismatched.md"), "---\ndoc_type: adr\nid: ADR-PROJ-0021\n---\n\n# x\n");
    ws.writeRaw(join(dir, "ADR-PROJ-0009-nine.md"), "---\ndoc_type: adr\nid: ADR-PROJ-0009\n---\n\n# x\n");

    expect(await scanForHighestId(dir, ADR_PATTERN)).toBe(21);
  });

  it("strips surrounding quotes from a quoted frontmatter id", async () => {
    const dir = join(ws.root, "scan-quoted");
    ws.writeRaw(join(dir, "quoted.md"), '---\ndoc_type: adr\nid: "ADR-PROJ-0005"\n---\n\n# x\n');
    ws.writeRaw(join(dir, "single.md"), "---\ndoc_type: adr\nid: 'ADR-PROJ-0006'\n---\n\n# x\n");

    expect(await scanForHighestId(dir, ADR_PATTERN)).toBe(6);
  });

  it("recurses into nested subdirectories", async () => {
    const dir = join(ws.root, "scan-nested");
    ws.writeRaw(join(dir, "a", "b", "c", "ADR-PROJ-0033-deep.md"), "---\nid: ADR-PROJ-0033\ntitle: Deep\n---\n\n# x\n");

    expect(await scanForHighestId(dir, ADR_PATTERN)).toBe(33);
  });

  it("ignores non-.md files even when their name matches the pattern", async () => {
    const dir = join(ws.root, "scan-nonmd");
    ws.writeRaw(join(dir, "ADR-PROJ-0099-backup.md.bak"), "id: ADR-PROJ-0099\n");
    ws.writeRaw(join(dir, "ADR-PROJ-0098-notes.txt"), "id: ADR-PROJ-0098\n");
    ws.writeRaw(join(dir, "ADR-PROJ-0002-real.md"), "---\nid: ADR-PROJ-0002\ntitle: Real\n---\n\n# x\n");

    expect(await scanForHighestId(dir, ADR_PATTERN)).toBe(2);
  });

  it("returns 0 for a directory that does not exist and for an empty one", async () => {
    expect(await scanForHighestId(join(ws.root, "no-such-dir"), ADR_PATTERN)).toBe(0);

    const empty = join(ws.root, "scan-empty");
    mkdirSync(empty, { recursive: true });
    expect(await scanForHighestId(empty, ADR_PATTERN)).toBe(0);
  });

  // The id is read from the parsed frontmatter block only, so an `id:` inside a fenced
  // code block in the body no longer raises the initiative's ID floor.
  it("ignores an `id:` inside a fenced code block in the BODY", async () => {
    const dir = join(ws.root, "scan-body-id");
    ws.writeRaw(
      join(dir, "explainer.md"),
      [
        "---",
        "doc_type: adr",
        "title: Explainer", // note: no frontmatter `id:` key at all
        "---",
        "",
        "# Explainer",
        "",
        "```yaml",
        "name: example",
        "id: ADR-PROJ-0099",
        "```",
        "",
      ].join("\n"),
    );

    expect(await scanForHighestId(dir, ADR_PATTERN)).toBe(0);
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
  // scanForHighestId now honours SKIP_FILES like every other walker: a `_template-*.md`
  // holding a placeholder id is invisible to the store, the index and validate, and no
  // longer sets the ID floor either.
  it("skips a _template- file the document store also skips", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    ws.writeSource(
      "my-initiative/decisions/_template-adr.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0099",
        title: "Template",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# template",
      { conform: false },
    );

    // The store cannot see it (SKIP_FILES) …
    const docs = await getAllDocuments(ws.engine, true);
    expect(docs.map(d => d.id)).toEqual([]);
    // … and the mint scan skips it too, so the sequence starts fresh.
    const res = await scaffoldDocument(ws.engine, {
      type: "adr",
      initiative: "my-initiative",
      title: "After Template",
    });
    expect(res.id).toBe("ADR-PROJ-0001");
  });

  it("overflows the 4-digit pad rather than wrapping when the sequence passes 9999", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    ws.writeSource(
      "my-initiative/decisions/accepted/ADR-PROJ-9999-last.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-9999",
        title: "Last",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# body",
    );

    const res = await scaffoldDocument(ws.engine, { type: "adr", initiative: "my-initiative", title: "Ten Thousand" });
    expect(res.id).toBe("ADR-PROJ-10000");
    expect(res.fileName).toBe("ADR-PROJ-10000-ten-thousand.md");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// scaffold.ts — id derivation, placement, and the exact bytes emitted
// ─────────────────────────────────────────────────────────────────────────────

describe("scaffoldDocument id prefixes", () => {
  it("drops the RFC/EVID infix entirely when adr_prefix has none", async () => {
    // "ADR".replace(/^ADR-?/, "") === "" → the infix-less branch of getIdPrefix.
    ws.addInitiative("bare-initiative", { adr_prefix: "ADR" });

    const adr = await scaffoldDocument(ws.engine, { type: "adr", initiative: "bare-initiative", title: "A" });
    const rfc = await scaffoldDocument(ws.engine, { type: "rfc", initiative: "bare-initiative", title: "B" });
    const evid = await scaffoldDocument(ws.engine, { type: "evid", initiative: "bare-initiative", title: "C" });

    expect([adr.id, rfc.id, evid.id]).toEqual(["ADR-0001", "RFC-0001", "EVID-0001"]);
  });

  it("falls back to the literal prefix ADR when there is no manifest and no charter", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    rmSync(join(ws.sourceRoot, "my-initiative", "initiative.json"));
    ws.reset(); // the manifest is now "absent", so scaffolding is allowed to proceed

    const res = await scaffoldDocument(ws.engine, { type: "adr", initiative: "my-initiative", title: "No Manifest" });
    expect(res.id).toBe("ADR-0001");
  });
});

describe("scaffoldDocument placement", () => {
  it("throws naming the missing directory when targetDir does not exist", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    const missing = join(ws.sourceRoot, "my-initiative", "decisions", "nowhere");

    await expect(
      scaffoldDocument(ws.engine, { type: "adr", initiative: "my-initiative", title: "Homeless", targetDir: missing }),
    ).rejects.toThrow(`Target directory does not exist: ${missing}`);
  });

  it("descends into a draft/ subdir of an EXPLICIT targetDir, for ADRs only", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    const pending = join(ws.sourceRoot, "my-initiative", "decisions", "pending");
    mkdirSync(join(pending, "draft"), { recursive: true });
    mkdirSync(join(ws.sourceRoot, "my-initiative", "proposals", "draft"), { recursive: true });

    const adr = await scaffoldDocument(ws.engine, {
      type: "adr",
      initiative: "my-initiative",
      title: "Adr",
      targetDir: pending,
    });
    expect(adr.filePath).toBe(join(pending, "draft", "ADR-PROJ-0001-adr.md"));

    // RFCs never consult draft/ — the check is gated on docType === "adr".
    const rfc = await scaffoldDocument(ws.engine, { type: "rfc", initiative: "my-initiative", title: "Rfc" });
    expect(rfc.filePath).toBe(join(ws.sourceRoot, "my-initiative", "proposals", "RFC-PROJ-0001-rfc.md"));
  });
});

describe("scaffoldDocument emitted content", () => {
  it("emits exactly this file for a minimal ADR (frontmatter keys, order, blank lines, sections)", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });

    const res = await scaffoldDocument(ws.engine, { type: "adr", initiative: "my-initiative", title: "My Decision" });

    expect(withStableDate(res.content)).toEqual([
      "---",
      "doc_type: adr",
      "id: ADR-PROJ-0001",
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
      "# ADR-PROJ-0001: My Decision",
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
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/x"] });

    const res = await scaffoldDocument(ws.engine, {
      type: "adr",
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
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/x", "layer/api"] });

    const domainOnly = await scaffoldDocument(ws.engine, {
      type: "adr",
      initiative: "my-initiative",
      title: "D",
      domain: "topic/x",
    });
    expect(domainOnly.content).toContain('tags: ["topic/x"]');

    const layersOnly = await scaffoldDocument(ws.engine, {
      type: "adr",
      initiative: "my-initiative",
      title: "L",
      layers: ["layer/api"],
    });
    expect(layersOnly.content).toContain('tags: ["layer/api"]');
  });

  it("kebabs punctuation out of the file name while the title round-trips verbatim", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });

    const res = await scaffoldDocument(ws.engine, {
      type: "adr",
      initiative: "my-initiative",
      title: 'Introduction to "Deep Learning" & AI',
      execute: true,
    });

    expect(res.fileName).toBe("ADR-PROJ-0001-introduction-to-deep-learning-ai.md");
    expect(readFm(res.filePath)!.title).toBe('Introduction to "Deep Learning" & AI');
  });

  // A title with no kebab-able characters yields an empty slug; the file name then falls
  // back to the id alone rather than ending in a bare hyphen (which would collide any two
  // such titles on the same name).
  it("falls back to the id for the file name when the title kebabs to nothing", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });

    const res = await scaffoldDocument(ws.engine, {
      type: "adr",
      initiative: "my-initiative",
      title: "???",
      execute: true,
    });

    expect(res.fileName).toBe("ADR-PROJ-0001.md");
    expect(existsSync(res.filePath)).toBe(true);
    expect(readFm(res.filePath)!.title).toBe("???");
  });

  it("writes byte-for-byte what the preceding dry run previewed", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });

    const preview = await scaffoldDocument(ws.engine, {
      type: "evid",
      initiative: "my-initiative",
      title: "Same Bytes",
    });
    const written = await scaffoldDocument(ws.engine, {
      type: "evid",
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
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    ws.writeSource("my-initiative/decisions/superseded/ADR-PROJ-0001-old.md", {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "Old",
      status: "superseded",
      initiative: "my-initiative",
      date: "2026-01-01",
      succeeded_by: ["ADR-PROJ-0002", "ADR-PROJ-0003"],
      aliases: ["the old way", "v1"],
    });
    // A hand-authored bare scalar rather than a list.
    writeRawDoc(
      "decisions/superseded",
      "ADR-PROJ-0004-scalar.md",
      "doc_type: adr\nid: ADR-PROJ-0004\ntitle: Scalar\nstatus: superseded\ninitiative: my-initiative\ndate: 2026-01-01\nsucceeded_by: ADR-PROJ-0005\n",
    );

    const docs = await getAllDocuments(ws.engine, true);
    const list = docs.find(d => d.id === "ADR-PROJ-0001")!;
    expect(list.succeeded_by).toEqual(["ADR-PROJ-0002", "ADR-PROJ-0003"]);
    expect(list.aliases).toEqual(["the old way", "v1"]);

    // A scalar is silently dropped rather than wrapped — the successor is invisible here.
    const scalar = docs.find(d => d.id === "ADR-PROJ-0004")!;
    expect(scalar.succeeded_by).toEqual([]);
    expect(scalar.aliases).toEqual([]);
  });

  it("extracts provenance/* into its own field while leaving `tags` complete", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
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
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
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
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    ws.writeSource("my-initiative/evidence/EVID-untitled.md", { doc_type: "evidence", title: "Has Title Only" });

    const docs = await getAllDocuments(ws.engine, true);
    expect(docs).toHaveLength(1);
    expect(docs[0].id).toBe("");
    expect(docs[0].title).toBe("Has Title Only");
  });
});

describe("wiki scanning uses WIKI_SKIP_FILES, not SKIP_FILES", () => {
  it("skips SCHEMA./index./log./README. but keeps names that merely start with those words", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    for (const name of ["SCHEMA.md", "index.md", "log.md", "README.md"]) {
      ws.writeWiki(name, { title: name, summary: "s", initiative: "my-initiative" }, "# skip");
    }
    // The skip pattern demands a literal "." right after the word.
    ws.writeWiki("indexes.md", { title: "Indexes", summary: "s", initiative: "my-initiative" }, "# keep");
    ws.writeWiki("rules/naming.md", { title: "Naming", summary: "s", initiative: "my-initiative" }, "# keep");

    const ids = (await getAllDocuments(ws.engine, true)).map(d => d.id).sort();
    expect(ids).toEqual(["wiki/indexes", "wiki/rules/naming"]);
  });

  it("keeps a wiki _template- page, which the same name under source/ would have skipped", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    ws.writeWiki("_template-page.md", { title: "Template", summary: "s", initiative: "my-initiative" }, "# t");
    ws.writeSource(
      "my-initiative/decisions/_template-adr.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0001",
        title: "Template",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# t",
      { conform: false },
    );

    const ids = (await getAllDocuments(ws.engine, true)).map(d => d.id);
    expect(ids).toEqual(["wiki/_template-page"]);
  });
});

describe("getDocumentById resolution order and fallback scope", () => {
  it("prefers an exact id over a namespaced suffix match", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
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
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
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
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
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
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    ws.writeSource("my-initiative/decisions/accepted/ADR-PROJ-0001-a.md", {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "A",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
    });

    const first = await getAllDocuments(ws.engine, true);
    expect(first.map(d => d.id)).toEqual(["ADR-PROJ-0001"]);

    first.length = 0; // a caller "filters in place"

    const second = await getAllDocuments(ws.engine);
    expect(second).not.toBe(first); // a fresh copy, not the same object
    expect(second.map(d => d.id)).toEqual(["ADR-PROJ-0001"]);

    // A forced rebuild is likewise unaffected.
    expect((await getAllDocuments(ws.engine, true)).map(d => d.id)).toEqual(["ADR-PROJ-0001"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// lookup.ts — scan surface and input handling
// ─────────────────────────────────────────────────────────────────────────────

describe("lookupCore scan surface", () => {
  beforeEach(() => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    ws.writeSource("my-initiative/decisions/accepted/ADR-PROJ-0001-x.md", {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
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
      "---\ndoc_type: adr\nid: OLD-0001\ntitle: Retired\nstatus: archived\ninitiative: my-initiative\n---\n\n# old\n",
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

    const res = await lookupCore(ws.engine, ["ADR-PROJ-0001"], { dirs: [decisions, decisions] });
    expect(res.found).toHaveLength(1);
    expect(res.found[0].file).toBe(
      join("source", "initiatives", "my-initiative", "decisions", "accepted", "ADR-PROJ-0001-x.md"),
    );
  });

  it("never resolves an id that lives in a SKIP_FILES-matching file", async () => {
    ws.writeSource(
      "my-initiative/decisions/_template-adr.md",
      {
        doc_type: "adr",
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
        doc_type: "adr",
        id: "AUD-0001",
        title: "Audit",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# a",
      { conform: false },
    );

    const res = await lookupCore(ws.engine, ["TPL-0001", "AUD-0001", "ADR-PROJ-0001"]);
    expect(res.found.map(d => d.id)).toEqual(["ADR-PROJ-0001"]);
    expect(res.notFound).toEqual(["TPL-0001", "AUD-0001"]);
  });

  it("emits one result per REQUESTED id, so a repeated id is returned twice", async () => {
    const res = await lookupCore(ws.engine, ["ADR-PROJ-0001", "ADR-PROJ-0001", "GHOST", "GHOST"]);
    expect(res.found.map(d => d.id)).toEqual(["ADR-PROJ-0001", "ADR-PROJ-0001"]);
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
  const SUPERSEDED = () => join(ws.sourceRoot, "my-initiative", "decisions", "superseded", "ADR-PROJ-0001-old.md");

  async function supersede(succeededBy: string[]) {
    return transitionStatus(ws.engine, {
      id: "ADR-PROJ-0001",
      toStatus: "superseded",
      succeededBy,
      execute: true,
      noChangelog: true,
    });
  }

  beforeEach(() => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
  });

  it("shape D: normalizes an UNQUOTED bare scalar into a two-element flow array", async () => {
    writeRawDoc(
      "decisions/accepted",
      "ADR-PROJ-0001-old.md",
      "doc_type: adr\nid: ADR-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\nsucceeded_by: ADR-PROJ-0009\n",
    );

    await supersede(["ADR-PROJ-0002"]);

    expect(readFileSync(SUPERSEDED(), "utf-8")).toContain('succeeded_by: ["ADR-PROJ-0009", "ADR-PROJ-0002"]');
  });

  it("shape D: strips the quotes off a QUOTED scalar rather than nesting them", async () => {
    writeRawDoc(
      "decisions/accepted",
      "ADR-PROJ-0001-old.md",
      'doc_type: adr\nid: ADR-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\nsucceeded_by: "ADR-PROJ-0009"\n',
    );

    await supersede(["ADR-PROJ-0002"]);

    const moved = readFileSync(SUPERSEDED(), "utf-8");
    expect(moved).toContain('succeeded_by: ["ADR-PROJ-0009", "ADR-PROJ-0002"]');
    expect(readFm(SUPERSEDED())!.succeeded_by).toEqual(["ADR-PROJ-0009", "ADR-PROJ-0002"]);
  });

  it("shape D: reports no change when the scalar already names the successor", async () => {
    writeRawDoc(
      "decisions/accepted",
      "ADR-PROJ-0001-old.md",
      "doc_type: adr\nid: ADR-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\nsucceeded_by: ADR-PROJ-0002\n",
    );

    const res = await supersede(["ADR-PROJ-0002"]);

    const moved = readFileSync(SUPERSEDED(), "utf-8");
    expect(moved).toContain("succeeded_by: ADR-PROJ-0002"); // left as the scalar it was
    expect(moved).not.toContain("succeeded_by: [");
    expect(res.actions.map(a => a.description)).toContain('succeeded_by already lists "ADR-PROJ-0002" — no change');
    expect(moved).not.toContain("⚠️");
  });

  it("shape C: reports no change when the block list already names the successor", async () => {
    writeRawDoc(
      "decisions/accepted",
      "ADR-PROJ-0001-old.md",
      'doc_type: adr\nid: ADR-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nsucceeded_by:\n  - "ADR-PROJ-0002"\nlinks: []\n',
    );

    const res = await supersede(["ADR-PROJ-0002"]);

    const moved = readFileSync(SUPERSEDED(), "utf-8");
    expect(moved.match(/ADR-PROJ-0002/g)).toHaveLength(1);
    expect(res.actions.map(a => a.description)).toContain('succeeded_by already lists "ADR-PROJ-0002" — no change');
  });

  it("shape C: reuses the existing indentation and stops at the next frontmatter key", async () => {
    writeRawDoc(
      "decisions/accepted",
      "ADR-PROJ-0001-old.md",
      'doc_type: adr\nid: ADR-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nsucceeded_by:\n    - "ADR-PROJ-0009"\nlinks: []\n',
    );

    await supersede(["ADR-PROJ-0002"]);

    // Four-space indent preserved, and the new item lands BEFORE `links:`, not after it.
    expect(readFileSync(SUPERSEDED(), "utf-8")).toContain('    - "ADR-PROJ-0009"\n    - "ADR-PROJ-0002"\nlinks: []\n');
  });

  it("shape A: splices the new key immediately after the status line", async () => {
    writeRawDoc(
      "decisions/accepted",
      "ADR-PROJ-0001-old.md",
      "doc_type: adr\nid: ADR-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n",
    );

    await supersede(["ADR-PROJ-0002"]);

    expect(readFileSync(SUPERSEDED(), "utf-8")).toContain(
      'status: superseded\nsucceeded_by: ["ADR-PROJ-0002"]\ninitiative: my-initiative\n',
    );
  });

  it("shape A: falls back to the LAST frontmatter line when there is no status key", async () => {
    writeRawDoc(
      "decisions/accepted",
      "ADR-PROJ-0001-old.md",
      "doc_type: adr\nid: ADR-PROJ-0001\ntitle: Old\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n",
    );

    const res = await supersede(["ADR-PROJ-0002"]);

    expect(res.fromStatus).toBe("unknown");
    expect(readFileSync(SUPERSEDED(), "utf-8")).toContain('links: []\nsucceeded_by: ["ADR-PROJ-0002"]\n---\n');
  });

  it("drops empty-string successors before deciding anything", async () => {
    writeRawDoc(
      "decisions/accepted",
      "ADR-PROJ-0001-old.md",
      "doc_type: adr\nid: ADR-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n",
    );

    const res = await supersede(["", "ADR-PROJ-0002", ""]);

    expect(readFileSync(SUPERSEDED(), "utf-8")).toContain('succeeded_by: ["ADR-PROJ-0002"]');
    expect(res.actions.map(a => a.description)).toEqual([
      `Update frontmatter: status → superseded, date → ${today()}`,
      'Add succeeded_by: "ADR-PROJ-0002"',
      "Add deprecation notice after frontmatter",
      `Move: ${join("source", "initiatives", "my-initiative", "decisions", "accepted", "ADR-PROJ-0001-old.md")} → ` +
        join("source", "initiatives", "my-initiative", "decisions", "superseded", "ADR-PROJ-0001-old.md"),
    ]);
  });

  it("ignores succeededBy entirely for a non-superseded target status", async () => {
    writeRawDoc(
      "decisions/accepted",
      "ADR-PROJ-0001-old.md",
      "doc_type: adr\nid: ADR-PROJ-0001\ntitle: Old\nstatus: accepted\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n",
    );

    const res = await transitionStatus(ws.engine, {
      id: "ADR-PROJ-0001",
      toStatus: "archived",
      succeededBy: ["ADR-PROJ-0002"],
      execute: true,
      noChangelog: true,
    });

    const moved = readFileSync(
      join(ws.sourceRoot, "my-initiative", "decisions", "archived", "ADR-PROJ-0001-old.md"),
      "utf-8",
    );
    expect(moved).not.toContain("succeeded_by");
    expect(moved).not.toContain("⚠️");
    expect(res.actions.map(a => a.description).filter(d => d.includes("succeeded_by"))).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// transition.ts — status rewrite reach, folder root, changelog scope
// ─────────────────────────────────────────────────────────────────────────────

describe("transitionStatus rewrite reach and placement", () => {
  it("rewrites the date to today and reports the exact action strings for a no-move transition", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    const path = ws.writeSource("my-initiative/decisions/accepted/ADR-PROJ-0001-a.md", {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "A",
      status: "accepted",
      initiative: "my-initiative",
      date: "2026-01-01",
      links: [],
    });
    ws.writeRaw(join(ws.sourceRoot, "my-initiative", "changelog.md"), "# Changelog\n\n## Unreleased\n");

    // accepted → accepted: the destination folder equals the source folder, so no Move.
    const res = await transitionStatus(ws.engine, { id: "ADR-PROJ-0001", toStatus: "accepted", execute: true });

    expect(res.actions.map(a => a.description)).toEqual([
      `Update frontmatter: status → accepted, date → ${today()}`,
      'Append changelog: my-initiative — "ADR-PROJ-0001 status → accepted"',
    ]);
    expect(res.filePath).toBe(res.newFilePath);
    expect(readFm(path)!.date).toBe(today());
  });

  // updateStatus rewrites status/date only inside the frontmatter block. When the
  // frontmatter carries no `status` key, a `status:` line in the body is left untouched.
  it("leaves a body line alone when the frontmatter carries no status key", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    writeRawDoc(
      "decisions/accepted",
      "ADR-PROJ-0001-a.md",
      "doc_type: adr\nid: ADR-PROJ-0001\ntitle: A\ninitiative: my-initiative\ndate: 2026-01-01\nlinks: []\n",
      "# body\n\nstatus: legacy\n",
    );

    const res = await transitionStatus(ws.engine, {
      id: "ADR-PROJ-0001",
      toStatus: "archived",
      execute: true,
      noChangelog: true,
    });

    expect(res.fromStatus).toBe("unknown");
    const moved = readFileSync(
      join(ws.sourceRoot, "my-initiative", "decisions", "archived", "ADR-PROJ-0001-a.md"),
      "utf-8",
    );
    expect(
      readFm(join(ws.sourceRoot, "my-initiative", "decisions", "archived", "ADR-PROJ-0001-a.md"))!.status,
    ).toBeUndefined();
    expect(moved).toContain("# body\n\nstatus: legacy\n");
  });

  it("creates the status subfolder under proposals/ when an ADR happens to live there", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    ws.writeSource("my-initiative/proposals/ADR-PROJ-0001-misfiled.md", {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "Misfiled",
      status: "draft",
      initiative: "my-initiative",
      date: "2026-01-01",
      links: [],
    });

    const res = await transitionStatus(ws.engine, {
      id: "ADR-PROJ-0001",
      toStatus: "accepted",
      execute: true,
      noChangelog: true,
    });

    expect(res.newFilePath).toBe(
      join("source", "initiatives", "my-initiative", "proposals", "accepted", "ADR-PROJ-0001-misfiled.md"),
    );
    expect(existsSync(join(ws.sourceRoot, "my-initiative", "proposals", "accepted", "ADR-PROJ-0001-misfiled.md"))).toBe(
      true,
    );
  });

  it("neither moves nor changelogs a document that lives outside any initiative tree", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    // source/reports/ has no decisions|proposals|evidence ancestor and no "initiatives"
    // path segment, so both the move and the changelog are skipped — even for an ADR.
    const path = ws.writeReport(
      "ADR-PROJ-0001-stray.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0001",
        title: "Stray",
        status: "draft",
        initiative: "my-initiative",
        date: "2026-01-01",
      },
      "# body",
    );

    const res = await transitionStatus(ws.engine, { id: "ADR-PROJ-0001", toStatus: "accepted", execute: true });

    expect(res.actions.map(a => a.description)).toEqual([`Update frontmatter: status → accepted, date → ${today()}`]);
    expect(existsSync(path)).toBe(true);
    expect(readFm(path)!.status).toBe("accepted");
  });

  // The changelog append no longer hides its failure in a bare `catch {}`: a missing
  // changelog.md replaces the planned success action with a failure, so the action list —
  // what an agent reads back as the record of what happened — does not lie.
  it("reports the changelog append as failed when there is no changelog.md", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    ws.writeSource("my-initiative/decisions/draft/ADR-PROJ-0001-a.md", {
      doc_type: "adr",
      id: "ADR-PROJ-0001",
      title: "A",
      status: "draft",
      initiative: "my-initiative",
      date: "2026-01-01",
      links: [],
    });

    const res = await transitionStatus(ws.engine, { id: "ADR-PROJ-0001", toStatus: "accepted", execute: true });

    expect(res.executed).toBe(true);
    expect(res.actions.map(a => a.description)).not.toContain(
      'Append changelog: my-initiative — "ADR-PROJ-0001 status → accepted"',
    );
    expect(res.actions.some(a => a.description.startsWith("Changelog append failed: my-initiative"))).toBe(true);
    expect(existsSync(join(ws.sourceRoot, "my-initiative", "changelog.md"))).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// report.ts — initiative resolution, ordering, and the exact bytes emitted
// ─────────────────────────────────────────────────────────────────────────────

describe("reportIssue", () => {
  function seedAdr(id: string, initiative: string | null, title: string): void {
    const fm: Record<string, unknown> = {
      doc_type: "adr",
      id,
      title,
      status: "accepted",
      date: "2026-01-01",
    };
    if (initiative) fm.initiative = initiative;
    ws.writeSource(`my-initiative/decisions/accepted/${id}-${title.toLowerCase()}.md`, fm, "# body");
  }

  it("emits exactly this file for a minimal drift report", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    seedAdr("ADR-PROJ-0001", "my-initiative", "X");

    const res = await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["ADR-PROJ-0001"],
      description: "Docs drifted.",
    });

    expect(withStableDate(res.content)).toEqual([
      "---",
      "doc_type: report",
      "id: RPT-0001",
      'title: "Drift Report: ADR-PROJ-0001"',
      "report_type: drift",
      "status: open",
      "date: <today>",
      'reporter: "unknown"',
      'initiative: "my-initiative"',
      "related_sources:",
      "  - ADR-PROJ-0001",
      "---",
      "",
      "# Drift Report: ADR-PROJ-0001",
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
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    seedAdr("ADR-PROJ-0001", "my-initiative", "X");
    seedAdr("ADR-PROJ-0002", "my-initiative", "Y");

    const res = await reportIssue(ws.engine, {
      type: "missing-evidence",
      related_sources: ["ADR-PROJ-0002", "ADR-PROJ-0001"],
      description: "d",
    });

    expect(res.content).toContain("related_sources:\n  - ADR-PROJ-0002\n  - ADR-PROJ-0001\n---");
    expect(res.content).toContain('title: "Missing Evidence Report: ADR-PROJ-0002"');
    expect(res.path).toBe(join("source", "reports", "RPT-0001-adr-proj-0002-missing-evidence.md"));
  });

  it("ignores sources with no initiative field when picking the report's initiative", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    seedAdr("ADR-PROJ-0001", "my-initiative", "X");
    seedAdr("ADR-PROJ-0002", null, "Y"); // no `initiative:` key at all

    const res = await reportIssue(ws.engine, {
      type: "drift",
      related_sources: ["ADR-PROJ-0001", "ADR-PROJ-0002"],
      description: "d",
    });

    // The empty value is filtered out, so the set has one member → not cross-initiative.
    expect(res.content).toContain('initiative: "my-initiative"');
  });

  it("labels the report cross-initiative when NO source declares an initiative", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    seedAdr("ADR-PROJ-0001", null, "X");

    const res = await reportIssue(ws.engine, { type: "drift", related_sources: ["ADR-PROJ-0001"], description: "d" });

    expect(res.content).toContain('initiative: "cross-initiative"');
  });

  it("places the Context section between Observation and Resolution when context is given", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    seedAdr("ADR-PROJ-0001", "my-initiative", "X");

    const res = await reportIssue(ws.engine, {
      type: "contradiction",
      related_sources: ["ADR-PROJ-0001"],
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
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    seedAdr("ADR-PROJ-0001", "my-initiative", "X");
    const reportsDir = join(ws.root, "source", "reports");
    rmSync(reportsDir, { recursive: true, force: true });
    expect(existsSync(reportsDir)).toBe(false);

    const res = await reportIssue(ws.engine, { type: "drift", related_sources: ["ADR-PROJ-0001"], description: "d" });

    expect(res.executed).toBe(false);
    expect(existsSync(reportsDir)).toBe(false);
    expect(existsSync(join(reportsDir, "RPT-0001-adr-proj-0001-drift.md"))).toBe(false);
  });

  it("names every unresolved source in one INVALID_SOURCE_ID error", async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    seedAdr("ADR-PROJ-0001", "my-initiative", "X");

    await expect(
      reportIssue(ws.engine, {
        type: "drift",
        related_sources: ["GHOST-1", "ADR-PROJ-0001", "GHOST-2"],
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

  // The scan covers the same directories the store indexes — decisions/proposals/evidence
  // AND context/ and plan/ — so a tag on a context or plan document is no longer dropped
  // from the recovered vocabulary, matching the docstring's promise.
  it("sees tags across decisions/proposals/evidence and context/ and plan/", async () => {
    makeAbsent("my-initiative");
    ws.writeSource(
      "my-initiative/decisions/ADR-PROJ-0001-a.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0001",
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

    const res = await recoverInitiativeManifest(ws.engine, { slug: "my-initiative", execute: false });

    expect(res.inferredTags).toEqual(["topic/alpha", "topic/charter-only", "topic/plan-only"]);
    expect(res.documentsScanned).toBe(3);
  });

  it("skips SKIP_FILES documents and files with no frontmatter", async () => {
    makeAbsent("my-initiative");
    ws.writeSource(
      "my-initiative/decisions/ADR-PROJ-0001-a.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/alpha"],
      },
      "# body",
    );
    ws.writeSource(
      "my-initiative/decisions/_template-adr.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0000",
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

    const res = await recoverInitiativeManifest(ws.engine, { slug: "my-initiative", execute: false });

    expect(res.inferredTags).toEqual(["topic/alpha"]);
    expect(res.documentsScanned).toBe(1);
  });

  it("drops non-string entries from a tags array", async () => {
    makeAbsent("my-initiative");
    ws.writeSource(
      "my-initiative/decisions/ADR-PROJ-0001-a.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/alpha", 42, true],
      },
      "# body",
    );
    ws.reset();

    const res = await recoverInitiativeManifest(ws.engine, { slug: "my-initiative", execute: false });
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
      "my-initiative/decisions/ADR-RECOV-0001-a.md",
      {
        doc_type: "adr",
        id: "ADR-RECOV-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/beta", "topic/alpha"],
      },
      "# body",
    );
    ws.reset();

    const res = await recoverInitiativeManifest(ws.engine, { slug: "my-initiative", execute: false });

    expect(res.content).toBe(
      '{\n  "adr_prefix": "ADR-RECOV",\n  "tags": [\n    "topic/alpha",\n    "topic/beta"\n  ],\n  "recommends": []\n}\n',
    );
    expect(res.path).toBe(join("source", "initiatives", "my-initiative", "initiative.json"));
  });

  it("serializes an empty vocabulary as `tags: []` with no adr_prefix key", async () => {
    makeAbsent("my-initiative");

    const res = await recoverInitiativeManifest(ws.engine, { slug: "my-initiative", execute: false });

    expect(res.content).toBe('{\n  "tags": [],\n  "recommends": []\n}\n');
    expect(res.adrPrefix).toBeNull();
    expect(res.documentsScanned).toBe(0);
  });

  it("names every known slug in the unknown-initiative error", async () => {
    ws.addInitiative("alpha-initiative");
    ws.addInitiative("beta-initiative");

    await expect(recoverInitiativeManifest(ws.engine, { slug: "ghost", execute: false })).rejects.toThrow(
      'Unknown initiative "ghost". Known: alpha-initiative, beta-initiative',
    );
  });

  it("drops the document cache on execute, so the next read sees the recovered tree", async () => {
    makeAbsent("my-initiative");
    await getAllDocuments(ws.engine, true); // cache built while the tree is empty
    ws.writeSource(
      "my-initiative/decisions/ADR-PROJ-0001-a.md",
      {
        doc_type: "adr",
        id: "ADR-PROJ-0001",
        title: "A",
        status: "accepted",
        initiative: "my-initiative",
        date: "2026-01-01",
        tags: ["topic/alpha"],
      },
      "# body",
    );
    expect((await getAllDocuments(ws.engine)).map(d => d.id)).toEqual([]); // still the stale cache

    await recoverInitiativeManifest(ws.engine, { slug: "my-initiative", execute: true });

    expect((await getAllDocuments(ws.engine)).map(d => d.id)).toEqual(["ADR-PROJ-0001"]);
  });
});
