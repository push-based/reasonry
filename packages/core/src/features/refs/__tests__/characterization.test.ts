import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { join } from "node:path";
import { orphansCore, refsCore } from "../refs.js";
import { TempWorkspace, doc } from "@wikiphant/test-utils";

// ── Characterization: the reference engine as it behaves TODAY ───────────────
//
// refs.test.ts pins the mainline contract (frontmatter vs inline, refType filter,
// succeeded_by / resolves / refined_by, the flat links array, orphan listing).
// This file pins the parts that a library swap would silently move:
//
//   * the WIKI half of loadFiles — wiki pages are reference sources too, with a
//     synthesized `wiki/<relpath>` id, their own skip pattern, and a top-level
//     `sources` array that is read by a DIFFERENT code path than `links`;
//   * the byte arithmetic behind `lineNum` and `context` — computed from
//     raw.length - body.length, so any change to how the frontmatter/body split is
//     produced (remark/mdast, the yaml package) shifts every reported line number;
//   * which files the scan reaches: every Markdown file with frontmatter in a type
//     folder, nested ones included — the future tinyglobby walker must
//     reproduce this exactly;
//   * case sensitivity, duplicate entries, and unknown refType — the quiet
//     zero-result paths, where a regression produces no error at all;
//   * the Q-KI-0011 invariant: the inline-id regex is rebuilt on every core call,
//     so an initiative added after this module loaded is still detected.
//
// One SUSPECTED BUG finding is characterized (not fixed) below: a non-string entry in a
// wiki `sources` array throws instead of being skipped the way `links` entries are.

/** Uppercased source ids that reference a target, sorted for order-independence. */
function sourceIds(entry: { sources: Array<{ sourceId: string | null }> }): string[] {
  return entry.sources
    .map(s => s.sourceId)
    .filter((x): x is string => x !== null)
    .sort();
}

// ── The main fixture: one initiative + a wiki, each target id exercised by a
//    disjoint set of documents so counts never bleed between tests. ───────────

describe("refsCore — wiki pages, inline geometry, and scan exclusions", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    // ── DEC-PROJ-0001: referenced only from the wiki ──────────────────────────
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-base.md",
      { doc_type: "decision", id: "DEC-PROJ-0001", title: "Base", status: "accepted", initiative: "my-initiative" },
      "# Base\nNo outgoing references.",
    );
    // No `id` in frontmatter → loadFiles synthesizes one from the path.
    ws.writeWiki(
      "rules/naming.md",
      {
        title: "Naming rules",
        category: "rule",
        intent: "enforce",
        initiative: "my-initiative",
        sources: [{ id: "DEC-PROJ-0001", resource: "x" }],
      },
      "# Naming\nThe body names no ids.",
    );
    // An explicit `id` must survive — the synthesizer only fills a missing one.
    ws.writeWiki(
      "guides/how-to.md",
      { id: "WIKI-GUIDE-HOWTO", title: "How to", category: "guide", intent: "execute", initiative: "my-initiative" },
      "# How to\nFollow DEC-PROJ-0001 when naming things.",
    );
    // wiki/index.md is matched by WIKI_SKIP_FILES → never scanned.
    ws.writeWiki(
      "index.md",
      {
        title: "Index",
        category: "guide",
        intent: "execute",
        initiative: "my-initiative",
        sources: [{ id: "DEC-PROJ-0001", resource: "x" }],
      },
      "# Index",
    );
    // …but WIKI_SKIP_FILES REPLACES SKIP_FILES for the wiki walk, so a `_template-`
    // file — skipped everywhere else — is scanned here.
    ws.writeWiki(
      "_template-page.md",
      {
        title: "Template",
        category: "guide",
        intent: "execute",
        initiative: "my-initiative",
        sources: [{ id: "DEC-PROJ-0001", resource: "x" }],
      },
      "# Template",
    );

    // ── DEC-PROJ-0010: referenced only by itself ─────────────────────────────
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0010-self.md",
      { doc_type: "decision", id: "DEC-PROJ-0010", title: "Self", status: "accepted", initiative: "my-initiative" },
      "# Self\nThis revisits DEC-PROJ-0010 itself.",
    );

    // ── DEC-PROJ-0020: referenced in lowercase, both in frontmatter and inline ─
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0021-lower.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0021",
        title: "Lowercase refs",
        status: "accepted",
        initiative: "my-initiative",
        links: ["dec-proj-0020"],
      },
      "# Lower\nAlso mentions dec-proj-0020 in the body.",
    );

    // ── DEC-PROJ-0030: inline geometry. conform:false keeps the body byte-exact
    //    so the expected line numbers below are computable by hand. ────────────
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0031-inline.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0031",
        title: "Inline shapes",
        status: "accepted",
        initiative: "my-initiative",
        links: ["DEC-PROJ-0030", "DEC-PROJ-0030"],
      },
      [
        "# Inline shapes",
        "",
        "    Indented mention of DEC-PROJ-0030 here.",
        "DEC-PROJ-0030 and DEC-PROJ-0030 twice on one line.",
        `${"A".repeat(130)} DEC-PROJ-0030 tail.`,
      ].join("\n"),
      { conform: false },
    );

    // ── DEC-PROJ-0032: named only inside another doc's frontmatter TEXT ───────
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0035-summary.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0035",
        title: "Summary mention",
        summary: "Follows on from DEC-PROJ-0032.",
        status: "accepted",
        initiative: "my-initiative",
      },
      "# Summary mention\nThe body itself names no ids.",
    );

    // ── DEC-PROJ-0040: one reachable referrer plus two unreachable ones ───────
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0041-ok.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0041",
        title: "Reachable",
        status: "accepted",
        initiative: "my-initiative",
        links: ["DEC-PROJ-0040"],
      },
      "# Reachable\nAlso cites DEC-PROJ-0040 inline.",
    );
    ws.writeSource(
      "my-initiative/evidence/raw/notes.md",
      {
        doc_type: "evidence",
        id: "EVID-PROJ-0900",
        title: "Raw notes",
        status: "draft",
        initiative: "my-initiative",
        links: ["DEC-PROJ-0040"],
      },
      "Raw notes cite DEC-PROJ-0040.",
      { conform: false },
    );
    ws.writeRaw(
      join(ws.sourceRoot, "my-initiative", "decisions", "README.md"),
      doc(
        {
          doc_type: "decision",
          id: "DEC-PROJ-0901",
          title: "Readme",
          status: "draft",
          initiative: "my-initiative",
          links: ["DEC-PROJ-0040"],
        },
        "The README cites DEC-PROJ-0040.",
      ),
    );

    ws.reset();
  });

  afterAll(() => ws.cleanup());

  it("treats a wiki page's top-level `sources` array as a frontmatter reference", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"]);
    const entry = references["DEC-PROJ-0001"];
    // rules/naming.md (sources) + guides/how-to.md (inline) + _template-page.md (sources).
    // index.md is skipped by WIKI_SKIP_FILES, so it contributes nothing.
    expect(sourceIds(entry)).toEqual(["WIKI-GUIDE-HOWTO", "WIKI/RULES/NAMING", "WIKI/_TEMPLATE-PAGE"]);
    expect(entry.referencingFiles).toBe(3);
    expect(entry.totalReferences).toBe(3);

    const naming = entry.sources.find(s => s.sourceId === "WIKI/RULES/NAMING")!;
    expect(naming.sourcePath).toBe(join("wiki", "rules", "naming.md"));
    expect(naming.isSelf).toBe(false);
    expect(naming.refs).toEqual([{ refType: "frontmatter", targetId: "DEC-PROJ-0001", linkField: "sources" }]);
  });

  it("synthesizes a wiki id from the path but keeps an explicit one", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"]);
    const entry = references["DEC-PROJ-0001"];
    // The synthesized id is `wiki/<relpath minus .md>`, uppercased on read-back;
    // path separators survive, so it is not a legal document ID shape.
    expect(sourceIds(entry)).toContain("WIKI/RULES/NAMING");
    // guides/how-to.md declares its own id, which is left alone.
    const guide = entry.sources.find(s => s.sourcePath === join("wiki", "guides", "how-to.md"))!;
    expect(guide.sourceId).toBe("WIKI-GUIDE-HOWTO");
    expect(guide.refs.map(r => r.refType)).toEqual(["inline"]);
  });

  it("skips wiki/index.md but scans a wiki file named `_template-`", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"], { refType: "frontmatter" });
    const ids = sourceIds(references["DEC-PROJ-0001"]);
    // WIKI_SKIP_FILES skips only the OKF reserved files: index.md drops out,
    // `_template-page.md` is read.
    expect(ids).not.toContain("WIKI/INDEX");
    expect(ids).toEqual(["WIKI/RULES/NAMING", "WIKI/_TEMPLATE-PAGE"]);
  });

  it("counts a document's reference to itself and flags it isSelf", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0010"]);
    const entry = references["DEC-PROJ-0010"];
    // orphansCore skips self-references; refsCore does NOT — it reports them as a
    // normal source, marked isSelf so the caller can decide.
    expect(entry.referencingFiles).toBe(1);
    expect(entry.totalReferences).toBe(1);
    expect(entry.sources[0].sourceId).toBe("DEC-PROJ-0010");
    expect(entry.sources[0].isSelf).toBe(true);
    expect(entry.sources[0].refs[0].refType).toBe("inline");
  });

  it("matches frontmatter values case-insensitively but inline text case-sensitively", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0020"]);
    const entry = references["DEC-PROJ-0020"];
    // The frontmatter value `dec-proj-0020` is uppercased before comparison, so it
    // matches. The inline `dec-proj-0020` does NOT: the id regex carries only /g,
    // never /i, so lowercase body text is invisible to the scanner.
    expect(entry.totalReferences).toBe(1);
    expect(entry.sources[0].refs).toEqual([{ refType: "frontmatter", targetId: "DEC-PROJ-0020", linkField: "links" }]);
  });

  it("matches a QUERY id that is not upper case, and keys the hit as the query wrote it", async () => {
    const { references } = await refsCore(ws.engine, ["dec-proj-0020"]);
    expect(references["dec-proj-0020"].totalReferences).toBe(1);
    expect(references["dec-proj-0020"].sources[0].refs).toEqual([
      { refType: "frontmatter", targetId: "dec-proj-0020", linkField: "links" },
    ]);
  });

  it("reports 1-based file line numbers for inline references", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0030"], { refType: "inline" });
    const refs = references["DEC-PROJ-0030"].sources[0].refs;
    // The fixture's frontmatter block occupies lines 1-8 (--- + 6 keys + ---) and
    // line 9 is the blank separator, so the body's first line is line 10. lineNum is
    // reconstructed from raw.length - body.length, which is exactly what a different
    // frontmatter splitter would change.
    expect(refs.map(r => r.lineNum)).toEqual([12, 13, 13, 14]);
  });

  it("records every inline occurrence on a line, with the trimmed 120-char context", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0030"], { refType: "inline" });
    const refs = references["DEC-PROJ-0030"].sources[0].refs;
    expect(refs).toHaveLength(4);

    // Leading indentation is trimmed away.
    expect(refs[0].context).toBe("Indented mention of DEC-PROJ-0030 here.");
    // Two hits on one line → two refs sharing a line number and an identical context.
    expect(refs[1].context).toBe("DEC-PROJ-0030 and DEC-PROJ-0030 twice on one line.");
    expect(refs[2].context).toBe(refs[1].context);
    // The context is a hard 120-char prefix: on a long line the matched id can fall
    // outside the excerpt entirely, so context is not a safe place to re-detect it.
    expect(refs[3].context).toBe("A".repeat(120));
    expect(refs[3].context).not.toContain("DEC-PROJ-0030");
  });

  it("does not deduplicate repeated frontmatter entries", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0030"], { refType: "frontmatter" });
    const entry = references["DEC-PROJ-0030"];
    // `links: ["DEC-PROJ-0030", "DEC-PROJ-0030"]` yields two refs, one referencing file.
    expect(entry.referencingFiles).toBe(1);
    expect(entry.totalReferences).toBe(2);
    expect(entry.sources[0].refs.map(r => r.linkField)).toEqual(["links", "links"]);
    // Frontmatter refs carry no position information at all.
    expect(entry.sources[0].refs[0].lineNum).toBeUndefined();
    expect(entry.sources[0].refs[0].context).toBeUndefined();
  });

  it("ignores an id that appears only in another document's frontmatter text", async () => {
    // DEC-PROJ-0032 is named in DEC-PROJ-0035's `summary:`. Only the link-bearing
    // fields are collected, and the inline scan starts after the frontmatter block,
    // so the mention is invisible from both directions.
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0032"]);
    expect(references["DEC-PROJ-0032"]).toEqual({ totalReferences: 0, referencingFiles: 0, sources: [] });
  });

  it("reaches every file with frontmatter in a type folder, whatever its name or depth", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0040"]);
    // Three files on disk link to DEC-PROJ-0040: the ordinary one, evidence/raw/notes.md,
    // and decisions/README.md. All three are documents.
    expect(sourceIds(references["DEC-PROJ-0040"])).toEqual(["DEC-PROJ-0041", "DEC-PROJ-0901", "EVID-PROJ-0900"]);
  });

  it("yields zero references for an unrecognized refType instead of raising", async () => {
    // The filter is `refType === "all" || r.refType === refType`, so any value that
    // is neither "all" nor a Ref["refType"] silently drops every reference.
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"], { refType: "bogus" });
    expect(references["DEC-PROJ-0001"]).toEqual({ totalReferences: 0, referencingFiles: 0, sources: [] });
  });

  it("splits one file's refs into a separate source entry per requested id", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0030", "DEC-PROJ-0040"]);
    // DEC-PROJ-0031 references only 0030, DEC-PROJ-0041 only 0040 — each target gets
    // its own entry keyed by the id exactly as the caller spelled it.
    expect(sourceIds(references["DEC-PROJ-0030"])).toEqual(["DEC-PROJ-0031"]);
    expect(sourceIds(references["DEC-PROJ-0040"])).toEqual(["DEC-PROJ-0041", "DEC-PROJ-0901", "EVID-PROJ-0900"]);
    expect(Object.keys(references).sort()).toEqual(["DEC-PROJ-0030", "DEC-PROJ-0040"]);
  });
});

// ── orphansCore over a corpus that includes the wiki ─────────────────────────

describe("orphansCore — wiki pages count as documents", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    // Referenced only from a wiki page.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-base.md",
      { doc_type: "decision", id: "DEC-PROJ-0001", title: "Base", status: "accepted", initiative: "my-initiative" },
      "# Base\nNo outgoing references.",
    );
    // Referenced only from a document that carries no id of its own.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0002-second.md",
      { doc_type: "decision", id: "DEC-PROJ-0002", title: "Second", status: "draft", initiative: "my-initiative" },
      "# Second\nNo outgoing references.",
    );
    ws.writeSource(
      "my-initiative/decisions/no-id.md",
      {
        doc_type: "decision",
        title: "No id at all",
        status: "draft",
        initiative: "my-initiative",
        links: ["DEC-PROJ-0002"],
      },
      "# No id\nThis file has no `id` field.",
    );
    ws.writeWiki(
      "rules/naming.md",
      {
        title: "Naming rules",
        category: "rule",
        intent: "enforce",
        initiative: "my-initiative",
        sources: [{ id: "DEC-PROJ-0001", resource: "x" }],
      },
      "# Naming\nThe body names no ids.",
    );
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  it("counts wiki pages but not id-less source documents in totalDocuments", async () => {
    const result = await orphansCore(ws.engine);
    // DEC-PROJ-0001, DEC-PROJ-0002 and the wiki page. no-id.md has no `id`, so it is
    // never entered into the id table — it can only ever act as a referrer.
    expect(result.totalDocuments).toBe(3);
  });

  it("lets a wiki page and an id-less document both rescue a target from orphanhood", async () => {
    const result = await orphansCore(ws.engine);
    // Only the wiki page itself is left: 0001 is held by the wiki's `sources`,
    // 0002 by the id-less file's `links`.
    expect(result.orphans.map(o => o.id)).toEqual(["WIKI/RULES/NAMING"]);
  });

  it('degrades a wiki page\'s missing status to "unknown" in the orphan entry', async () => {
    const result = await orphansCore(ws.engine);
    const page = result.orphans[0];
    // Wiki frontmatter has no `status` field, so the orphan row reports "unknown"
    // rather than omitting the column.
    expect(page).toEqual({
      id: "WIKI/RULES/NAMING",
      relPath: join("wiki", "rules", "naming.md"),
      title: "Naming rules",
      status: "unknown",
    });
  });
});

// ── Q-KI-0011: the inline regex must be rebuilt on every call ──────────────

describe("refsCore — inline id regex is rebuilt per call", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    // Body mention of an id belonging to a prefix that does not exist yet.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-inline.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Inline referrer",
        status: "accepted",
        initiative: "my-initiative",
      },
      "# Inline referrer\nThis depends on DEC-OPS-0001 from the other team.",
    );
    // Frontmatter reference to the same id — matched by set membership, never by the
    // regex, so it acts as the control arm across both phases.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0002-fm.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0002",
        title: "Frontmatter referrer",
        status: "accepted",
        initiative: "my-initiative",
        links: ["DEC-OPS-0001"],
      },
      "# Frontmatter referrer\nThe body names no ids.",
    );
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  it("picks up an initiative prefix added after this module was loaded", async () => {
    // Phase 1 — only DEC-PROJ is on disk, so the pattern is DEC-(?:PROJ)-\d{3,4}
    // and the inline DEC-OPS-0001 cannot match. This call also MATERIALIZES the
    // memoized pattern, which is what made the frozen-at-import version pass here.
    const before = await refsCore(ws.engine, ["DEC-OPS-0001"]);
    expect(sourceIds(before.references["DEC-OPS-0001"])).toEqual(["DEC-PROJ-0002"]);
    expect(before.references["DEC-OPS-0001"].totalReferences).toBe(1);

    // Phase 2 — a second initiative appears on disk (addInitiative resets the id
    // pattern cache). No module reload happens: refs.ts must re-derive its regex
    // inside the call, or the inline mention stays invisible (Q-KI-0011).
    ws.addInitiative("other-initiative", { prefix: "OPS" });
    const after = await refsCore(ws.engine, ["DEC-OPS-0001"]);
    const entry = after.references["DEC-OPS-0001"];
    expect(sourceIds(entry)).toEqual(["DEC-PROJ-0001", "DEC-PROJ-0002"]);
    expect(entry.totalReferences).toBe(2);
    const inline = entry.sources.find(s => s.sourceId === "DEC-PROJ-0001")!;
    expect(inline.refs).toEqual([
      {
        refType: "inline",
        targetId: "DEC-OPS-0001",
        lineNum: 10,
        context: "This depends on DEC-OPS-0001 from the other team.",
      },
    ]);
  });
});

// ── SUSPECTED BUG: the wiki is skipped when no initiative directory exists ───

describe("refsCore/orphansCore — wiki pages when no initiative directory exists", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace(); // source/initiatives/ exists but is empty
    ws.writeWiki(
      "rules/naming.md",
      {
        title: "Naming rules",
        category: "rule",
        intent: "enforce",
        initiative: "my-initiative",
        sources: [{ id: "DEC-PROJ-0001", resource: "x" }],
      },
      "# Naming\nThe body names no ids.",
    );
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  // The wiki walk does not depend on the initiative folders: a wiki-only workspace still
  // reports the wiki's references.
  it("finds wiki pages with no initiative on disk", async () => {
    const after = await refsCore(ws.engine, ["DEC-PROJ-0001"]);
    expect(sourceIds(after.references["DEC-PROJ-0001"])).toEqual(["WIKI/RULES/NAMING"]);
    expect(after.references["DEC-PROJ-0001"].totalReferences).toBe(1);
    expect((await orphansCore(ws.engine)).totalDocuments).toBe(1);
  });
});

// ── Malformed link entries: `links` is guarded, `sources` is not ─────────────

describe("refsCore — a non-string entry inside `links`", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-base.md",
      { doc_type: "decision", id: "DEC-PROJ-0001", title: "Base", status: "accepted", initiative: "my-initiative" },
      "# Base\nNo outgoing references.",
    );
    // The parser deliberately leaves a non-scalar link entry intact for the schema
    // layer, so extractRefs has to cope with a map sitting in the array.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0002-malformed.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0002",
        title: "Malformed",
        status: "accepted",
        initiative: "my-initiative",
        links: [{ id: "DEC-PROJ-0001" }],
      },
      "# Malformed\nThe body names no ids.",
    );
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  it("is skipped, leaving the target unreferenced rather than raising", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"]);
    // `collect()` filters on `typeof val !== "string"`, so the nested map is ignored
    // and the id it holds is NOT resolved.
    expect(references["DEC-PROJ-0001"]).toEqual({ totalReferences: 0, referencingFiles: 0, sources: [] });
    // Control: both documents WERE walked, so the zero above is the skip, not an empty
    // scan. (It is also the contrast arm for the `sources` case in the next describe,
    // where the identical value throws instead of being skipped.)
    expect((await orphansCore(ws.engine)).totalDocuments).toBe(2);
  });
});

describe("refsCore — a malformed entry inside a wiki `sources`", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-base.md",
      { doc_type: "decision", id: "DEC-PROJ-0001", title: "Base", status: "accepted", initiative: "my-initiative" },
      "# Base\nNo outgoing references.",
    );
    ws.writeWiki(
      "rules/naming.md",
      {
        title: "Naming rules",
        category: "rule",
        intent: "enforce",
        initiative: "my-initiative",
        // Neither entry is an { id, resource } map: a number, and a bare id string.
        sources: [12345, "DEC-PROJ-0001"],
      },
      "# Naming\nThe body names no ids.",
    );
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  // The `sources` branch now routes through `collect()`, which skips a non-string entry
  // (the `typeof val !== "string"` guard) instead of calling `.toUpperCase()` on it. One
  // malformed wiki page is left to the schema layer rather than taking down find_references
  // and the orphan report for the whole workspace.
  it("skips the malformed entry instead of aborting the scan", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"]);
    // The map-shaped `sources` entry produced no reference; nothing else points here.
    expect(references["DEC-PROJ-0001"]).toEqual({ totalReferences: 0, referencingFiles: 0, sources: [] });
    // The orphan report runs on the same path and no longer dies with it.
    await expect(orphansCore(ws.engine)).resolves.toBeDefined();
  });
});
