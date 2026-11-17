import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { join } from "node:path";
import { orphansCore, refsCore } from "../refs.js";
import { TempWorkspace, doc } from "@wikiphant/test-utils";

// NOTE on the inline ID regex: refs.ts builds its inline-id regex fresh on each
// core call from ID_PATTERNS.anyRoleId, which is derived from the on-disk initiative
// prefixes and reset by TempWorkspace.reset() (→ clearIdPatternCache). Because the
// pattern is re-derived from THIS workspace (prefix "PROJ") rather than
// frozen at module load, the DEC-PROJ-* fixtures below resolve regardless of which
// initiatives exist in the ambient repo — the fix landed for Q-KI-0011. Before it,
// refs.ts froze the regex at import time, so these passed in the empty template and
// failed in real multi-initiative repos where the pattern narrowed away from PROJ.

// Convenience: collect the uppercased source ids that reference a target.
function sourceIds(entry: { sources: Array<{ sourceId: string | null }> }): string[] {
  return entry.sources
    .map(s => s.sourceId)
    .filter((x): x is string => x !== null)
    .sort();
}

describe("refsCore with IDs not in upper case", () => {
  it("finds a namespaced ID and a lower-case ID, keyed as the caller wrote them", async () => {
    const ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-cites.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Cites the charter",
        status: "accepted",
        initiative: "my-initiative",
        links: ["my-initiative/CHARTER", "DEC-PROJ-0002"],
      },
      "# Body",
    );
    ws.reset();
    const { references } = await refsCore(ws.engine, ["my-initiative/CHARTER", "dec-proj-0002"]);
    expect(sourceIds(references["my-initiative/CHARTER"])).toEqual(["DEC-PROJ-0001"]);
    expect(references["my-initiative/CHARTER"].sources[0].isSelf).toBe(false);
    expect(references["dec-proj-0002"].referencingFiles).toBe(1);
    ws.cleanup();
  });
});

describe("refsCore", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    // Target of all references.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-base.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0001",
        title: "Base decision",
        status: "accepted",
        initiative: "my-initiative",
      },
      "# Base\nNo outgoing references here.",
    );
    // Frontmatter-only reference via the flat `links` array.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0002-fm.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0002",
        title: "Frontmatter ref",
        status: "accepted",
        initiative: "my-initiative",
        links: ["DEC-PROJ-0001"],
      },
      "# Builds on the base\nNo inline id in the body.",
    );
    // Inline-only reference in the body text.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0003-inline.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0003",
        title: "Inline ref",
        status: "accepted",
        initiative: "my-initiative",
      },
      "# Discussion\nThis builds on DEC-PROJ-0001 as prior art.",
    );
    // Both a frontmatter link AND an inline mention of the same target.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0004-both.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0004",
        title: "Both refs",
        status: "accepted",
        initiative: "my-initiative",
        links: ["DEC-PROJ-0001"],
      },
      "# Notes\nSee DEC-PROJ-0001 for the rationale.",
    );
    // A doc that lives OUTSIDE the initiative dirs — only seen via opts.dirs.
    ws.writeRaw(
      join(ws.root, "extra", "note.md"),
      doc(
        {
          doc_type: "decision",
          id: "DEC-PROJ-0100",
          title: "External note",
          status: "accepted",
          initiative: "my-initiative",
        },
        "# External\nDepends on DEC-PROJ-0001.",
      ),
    );
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  it("returns every doc that references a target id (frontmatter + inline)", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"]);
    const entry = references["DEC-PROJ-0001"];
    // 0002 (frontmatter), 0003 (inline), 0004 (both). The external note is not scanned by default.
    expect(entry.referencingFiles).toBe(3);
    expect(sourceIds(entry)).toEqual(["DEC-PROJ-0002", "DEC-PROJ-0003", "DEC-PROJ-0004"]);
    // 0002:1 + 0003:1 + 0004:2 = 4 individual references.
    expect(entry.totalReferences).toBe(4);
  });

  it("groups multiple refs from one file into a single source with isSelf=false", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"]);
    const src = references["DEC-PROJ-0001"].sources.find(s => s.sourceId === "DEC-PROJ-0004");
    expect(src).toBeDefined();
    expect(src!.isSelf).toBe(false);
    expect(src!.refs).toHaveLength(2);
    expect(src!.refs.map(r => r.refType).sort()).toEqual(["frontmatter", "inline"]);
  });

  it("honors refType=frontmatter (drops inline-only refs)", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"], { refType: "frontmatter" });
    const entry = references["DEC-PROJ-0001"];
    // 0002 (frontmatter) and 0004 (its frontmatter ref only); 0003 is inline-only → dropped.
    expect(sourceIds(entry)).toEqual(["DEC-PROJ-0002", "DEC-PROJ-0004"]);
    expect(entry.referencingFiles).toBe(2);
    expect(entry.totalReferences).toBe(2);
    for (const s of entry.sources) {
      for (const r of s.refs) expect(r.refType).toBe("frontmatter");
    }
    // The frontmatter field the reference came from is preserved. `links` is
    // untyped, so that is the field name for every entry inside it.
    const fm = entry.sources.find(s => s.sourceId === "DEC-PROJ-0002")!;
    expect(fm.refs[0].linkField).toBe("links");
  });

  it("honors refType=inline (drops frontmatter-only refs)", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"], { refType: "inline" });
    const entry = references["DEC-PROJ-0001"];
    // 0003 (inline) and 0004 (its inline ref only); 0002 is frontmatter-only → dropped.
    expect(sourceIds(entry)).toEqual(["DEC-PROJ-0003", "DEC-PROJ-0004"]);
    expect(entry.referencingFiles).toBe(2);
    expect(entry.totalReferences).toBe(2);
    const inlineRef = entry.sources[0].refs[0];
    expect(inlineRef.refType).toBe("inline");
    expect(typeof inlineRef.lineNum).toBe("number");
    expect(inlineRef.context).toContain("DEC-PROJ-0001");
  });

  it("reports zero references for an unknown id and handles multiple ids", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001", "DEC-PROJ-9999"]);
    expect(references["DEC-PROJ-0001"].referencingFiles).toBe(3);
    expect(references["DEC-PROJ-9999"]).toEqual({ totalReferences: 0, referencingFiles: 0, sources: [] });
  });

  it("scans additional directories passed via opts.dirs", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"], { dirs: [join(ws.root, "extra")] });
    const entry = references["DEC-PROJ-0001"];
    // Now the external note (DEC-PROJ-0100) is included alongside the three in-initiative docs.
    expect(sourceIds(entry)).toEqual(["DEC-PROJ-0002", "DEC-PROJ-0003", "DEC-PROJ-0004", "DEC-PROJ-0100"]);
    expect(entry.referencingFiles).toBe(4);
  });
});

describe("refsCore succeeded_by handling", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-old.md",
      { doc_type: "decision", id: "DEC-PROJ-0001", title: "Old", status: "accepted", initiative: "my-initiative" },
      "# Old base",
    );
    // succeeded_by pointing at 0001 but WITHOUT any `links` block.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0002-nolinks.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0002",
        title: "Superseded, no links",
        status: "superseded",
        initiative: "my-initiative",
        succeeded_by: ["DEC-PROJ-0001"],
      },
      "# Superseded without a links block",
    );
    // succeeded_by pointing at 0001, WITH an (unrelated) links block present.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0003-links.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0003",
        title: "Superseded, has links",
        status: "superseded",
        initiative: "my-initiative",
        succeeded_by: ["DEC-PROJ-0001"],
        links: ["DEC-PROJ-0002"],
      },
      "# Superseded with a links block",
    );
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  it("detects succeeded_by whether or not the doc also has a links block", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"], { refType: "frontmatter" });
    const entry = references["DEC-PROJ-0001"];
    // Both are counted: 0002 records succeeded_by with NO links block, 0003 with one.
    // succeeded_by is a top-level field, checked independently of the links block.
    expect([...sourceIds(entry)].sort()).toEqual(["DEC-PROJ-0002", "DEC-PROJ-0003"]);
    for (const id of ["DEC-PROJ-0002", "DEC-PROJ-0003"]) {
      const src = entry.sources.find(s => s.sourceId === id)!;
      expect(src.refs.some(r => r.linkField === "succeeded_by")).toBe(true);
    }
  });
});

describe("orphansCore", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    // Referenced by 0002 → not an orphan.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-base.md",
      { doc_type: "decision", id: "DEC-PROJ-0001", title: "Base", status: "accepted", initiative: "my-initiative" },
      "# Base",
    );
    // References 0001 but nothing references it → orphan.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0002-ref.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0002",
        title: "Refers to base",
        status: "accepted",
        initiative: "my-initiative",
        links: ["DEC-PROJ-0001"],
      },
      "# Uses the base",
    );
    // Only references ITSELF → still an orphan (self-refs are skipped).
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0003-self.md",
      { doc_type: "decision", id: "DEC-PROJ-0003", title: "Self", status: "draft", initiative: "my-initiative" },
      "# Self\nSee DEC-PROJ-0003 above.",
    );
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  it("counts every id-bearing doc in totalDocuments", async () => {
    const result = await orphansCore(ws.engine);
    expect(result.totalDocuments).toBe(3);
  });

  it("lists docs with no inbound references, skipping self-references", async () => {
    const result = await orphansCore(ws.engine);
    const ids = result.orphans.map(o => o.id).sort();
    // 0002 (unreferenced) and 0003 (self-ref only) are orphans; 0001 is referenced.
    expect(ids).toEqual(["DEC-PROJ-0002", "DEC-PROJ-0003"]);
    expect(ids).not.toContain("DEC-PROJ-0001");
  });

  it("carries title and status metadata on each orphan entry", async () => {
    const result = await orphansCore(ws.engine);
    const self = result.orphans.find(o => o.id === "DEC-PROJ-0003")!;
    expect(self.title).toBe("Self");
    expect(self.status).toBe("draft");
    expect(self.relPath).toContain("DEC-PROJ-0003-self.md");
  });
});

// Flat `links: [ID]` and the promoted top-level fields. Before extractRefs
// branched on Array.isArray, a flat array hit the map loop, whose values are
// strings ("0" -> "DEC-PROJ-0001"), failed the Array.isArray guard, and produced
// zero references — find_references reported the target as unreferenced.
describe("refsCore flat links and promoted top-level fields", () => {
  let ws: TempWorkspace;

  beforeAll(() => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });

    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0001-base.md",
      { doc_type: "decision", id: "DEC-PROJ-0001", title: "Base", status: "accepted", initiative: "my-initiative" },
      "# Base\nNothing outgoing.",
    );
    // Flat, untyped links array (the target shape).
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0002-flat.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0002",
        title: "Flat",
        status: "accepted",
        initiative: "my-initiative",
        links: ["DEC-PROJ-0001"],
      },
      "# Flat links\nBody mentions no ids.",
    );
    // A second flat-linked doc, so the multi-source assertions below still cover
    // more than one `links`-bearing document.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0003-flat2.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0003",
        title: "Flat two",
        status: "accepted",
        initiative: "my-initiative",
        links: ["DEC-PROJ-0001"],
      },
      "# Flat links\nBody mentions no ids.",
    );
    // succeeded_by: the sole supersession field.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0004-succ.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0004",
        title: "Succeeded",
        status: "superseded",
        initiative: "my-initiative",
        succeeded_by: ["DEC-PROJ-0001"],
      },
      "# Superseded\nBody mentions no ids.",
    );
    // resolves + refined_by, both top-level, no links block at all.
    ws.writeSource(
      "my-initiative/decisions/DEC-PROJ-0005-top.md",
      {
        doc_type: "decision",
        id: "DEC-PROJ-0005",
        title: "Top-level fields",
        status: "accepted",
        initiative: "my-initiative",
        resolves: ["DEC-PROJ-0001"],
        refined_by: ["DEC-PROJ-0001"],
      },
      "# Top-level\nBody mentions no ids.",
    );
    ws.reset();
  });

  afterAll(() => ws.cleanup());

  it("resolves a frontmatter reference held in a flat links array", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"], { refType: "frontmatter" });
    const src = references["DEC-PROJ-0001"].sources.find(s => s.sourceId === "DEC-PROJ-0002");
    expect(src, "flat-array links must produce a frontmatter reference").toBeDefined();
    // No per-key field name exists in the flat shape, so it is attributed to `links`.
    expect(src!.refs.map(r => r.linkField)).toEqual(["links"]);
  });

  it("collects links and the top-level fields side by side in one workspace", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"], { refType: "frontmatter" });
    const entry = references["DEC-PROJ-0001"];
    expect(sourceIds(entry)).toEqual(["DEC-PROJ-0002", "DEC-PROJ-0003", "DEC-PROJ-0004", "DEC-PROJ-0005"]);
    // Every `links` reference is attributed to `links` — there is no per-type
    // field name to report, so `related` must never appear as a linkField.
    const second = entry.sources.find(s => s.sourceId === "DEC-PROJ-0003")!;
    expect(second.refs.map(r => r.linkField)).toEqual(["links"]);
    const allFields = entry.sources.flatMap(s => s.refs.map(r => r.linkField));
    expect(allFields).not.toContain("related");
  });

  it("resolves succeeded_by, resolves and refined_by as frontmatter references", async () => {
    const { references } = await refsCore(ws.engine, ["DEC-PROJ-0001"], { refType: "frontmatter" });
    const entry = references["DEC-PROJ-0001"];
    const succ = entry.sources.find(s => s.sourceId === "DEC-PROJ-0004")!;
    expect(succ.refs.map(r => r.linkField)).toEqual(["succeeded_by"]);
    const top = entry.sources.find(s => s.sourceId === "DEC-PROJ-0005")!;
    expect(top.refs.map(r => r.linkField).sort()).toEqual(["refined_by", "resolves"]);
  });
});

describe("Markdown links between wiki pages", () => {
  it("finds a page linked only from another page, so it isn't an orphan", async () => {
    const ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { prefix: "PROJ" });
    ws.writeWiki("guides/caching.md", { title: "Caching" }, "# Caching\nNo links out.");
    ws.writeWiki("guides/index-page.md", { title: "Guides" }, "# Guides\n\nSee [the caching guide](caching.md) first.");
    ws.reset();

    const { references } = await refsCore(ws.engine, ["wiki/guides/caching"]);
    const entry = references["wiki/guides/caching"];
    expect(entry.sources.map(s => s.sourceId)).toEqual(["WIKI/GUIDES/INDEX-PAGE"]);
    expect(entry.sources[0].refs).toEqual([
      {
        refType: "inline",
        targetId: "wiki/guides/caching",
        lineNum: 7,
        context: "See [the caching guide](caching.md) first.",
      },
    ]);

    const { orphans } = await orphansCore(ws.engine);
    expect(orphans.map(o => o.id)).not.toContain("WIKI/GUIDES/CACHING");
    ws.cleanup();
  });
});
