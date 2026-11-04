import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateXrefsCore, extractBodyLinks } from "../xrefs.js";
import { validate } from "../run.js";
import { GRAPH_SCHEMA_VERSION } from "../../graph/version.js";
import { createEngine } from "../../../kernel/engine.js";
import { presetConfig } from "@docs-mcp/test-utils";

describe("extractBodyLinks", () => {
  it("extracts inline links, including titled ones", () => {
    const body = `See [a](./a.md) and [b](../up/b.md "Title").`;
    expect(extractBodyLinks(body)).toEqual(["./a.md", "../up/b.md"]);
  });

  it("extracts reference-style definitions", () => {
    const body = `Uses [ref][1].\n\n[1]: ./target.md\n`;
    expect(extractBodyLinks(body)).toContain("./target.md");
  });

  it("ignores links inside fenced code blocks and inline code", () => {
    const body = [
      "```md",
      "[example](./fenced.md)",
      "```",
      "And `[inline](./inline.md)` code.",
      "Real [link](./real.md).",
    ].join("\n");
    expect(extractBodyLinks(body)).toEqual(["./real.md"]);
  });
});

describe("validateXrefsCore body links and stale refs", () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "validator-test-"));

    // Accepted doc: links a doc it itself supersedes (self_superseded_ref, read
    // off ADR-T-0002's own succeeded_by), links an archived doc (stale_ref),
    // and has broken body links.
    writeFileSync(
      join(dir, "ADR-T-0001.md"),
      [
        "---",
        "id: ADR-T-0001",
        "doc_type: adr",
        "title: Test doc one",
        "status: accepted",
        'links: ["ADR-T-0002", "ADR-T-0003"]',
        "---",
        "",
        "Valid link: [three](./ADR-T-0003.md) and with fragment [sec](./ADR-T-0003.md#decision).",
        "Broken: [gone](./missing-doc.md) and again [gone2](./missing-doc.md).",
        "External: [ext](https://example.com/doc.md) and [mail](mailto:a@b.c).",
        "Non-md: [img](./diagram.png). Anchor only: [top](#top).",
        "",
        "```md",
        "[fenced example](./fenced-missing.md)",
        "```",
        "",
        "Inline `[code](./inline-missing.md)` link.",
        "",
        "[refdef]: ./also-missing.md",
      ].join("\n"),
    );

    // Superseded by 0001 — reverse link satisfied via 0001's supersedes.
    writeFileSync(
      join(dir, "ADR-T-0002.md"),
      [
        "---",
        "id: ADR-T-0002",
        "doc_type: adr",
        "title: Test doc two",
        "status: superseded",
        'succeeded_by: ["ADR-T-0001"]',
        "---",
        "",
        "History.",
      ].join("\n"),
    );

    // Archived target for the stale_ref check.
    writeFileSync(
      join(dir, "ADR-T-0003.md"),
      [
        "---",
        "id: ADR-T-0003",
        "doc_type: adr",
        "title: Test doc three",
        "status: superseded",
        "---",
        "",
        "## Decision",
        "Archived content.",
      ].join("\n"),
    );
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("flags broken body links as warnings, deduplicated per document", () => {
    const result = validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [dir] });
    const bodyIssues = result.issues.filter(i => i.type === "broken_body_link");
    expect(bodyIssues.map(i => i.message)).toEqual([
      "body link references missing file: ./missing-doc.md",
      "body link references missing file: ./also-missing.md",
    ]);
    expect(bodyIssues.every(i => i.severity === "warning")).toBe(true);
  });

  it("does not flag valid, external, non-md, anchor, or code-fenced links", () => {
    const result = validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [dir] });
    const messages = result.issues.map(i => i.message).join("\n");
    expect(messages).not.toContain("ADR-T-0003.md");
    expect(messages).not.toContain("fenced-missing");
    expect(messages).not.toContain("inline-missing");
    expect(messages).not.toContain("example.com");
    expect(messages).not.toContain("diagram.png");
  });

  it("flags a related link to a doc the document itself supersedes", () => {
    const result = validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [dir] });
    const self = result.issues.filter(i => i.type === "self_superseded_ref");
    expect(self).toHaveLength(1);
    expect(self[0].id).toBe("ADR-T-0001");
    expect(self[0].message).toContain("ADR-T-0002");
  });

  it("flags a related link to a doc superseded with no successor as stale_ref", () => {
    const result = validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [dir] });
    const stale = result.issues.filter(i => i.type === "stale_ref");
    expect(stale).toHaveLength(1);
    expect(stale[0].message).toContain("superseded ADR-T-0003 (superseded by unknown)");
  });

  it("counts all issues as warnings, not errors", () => {
    const result = validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [dir] });
    expect(result.totalErrors).toBe(0);
    expect(result.totalWarnings).toBe(4);
    expect(result.totalWarnings).toBe(result.issues.length);
  });

  it("propagates xref warnings into the orchestrated totals", async () => {
    const result = await validate(createEngine({ root: dir, config: presetConfig() }), "xrefs", { dirs: [dir] });
    expect(result.totalWarnings).toBe(4);
    expect(result.valid).toBe(true); // warnings don't fail non-strict runs
  });

  it("fails strict validation when xref warnings exist", async () => {
    const result = await validate(createEngine({ root: dir, config: presetConfig() }), "xrefs", {
      dirs: [dir],
      strict: true,
    });
    expect(result.valid).toBe(false);
  });

  it("rejects dirs for the targets that perform no directory scan", async () => {
    await expect(validate(createEngine({ root: dir, config: presetConfig() }), "all", { dirs: [dir] })).rejects.toThrow(
      /target "all"/,
    );
    await expect(
      validate(createEngine({ root: dir, config: presetConfig() }), "initiative", { dirs: [dir] }),
    ).rejects.toThrow(/target "initiative"/);
  });
});

// Xref existence checking for the flat `links: [ID]` shape and the promoted
// top-level fields (succeeded_by / resolves / refined_by).
describe("validateXrefsCore flat links and promoted top-level fields", () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "validator-flatlinks-test-"));

    // Flat links: one resolvable target, one dangling.
    writeFileSync(
      join(dir, "ADR-X-0001.md"),
      [
        "---",
        "id: ADR-X-0001",
        "doc_type: adr",
        "title: Flat",
        "status: accepted",
        "initiative: ini-1",
        'links: ["ADR-X-0002", "ADR-X-9999"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "ADR-X-0002.md"),
      [
        "---",
        "id: ADR-X-0002",
        "doc_type: adr",
        "title: Target",
        "status: accepted",
        "initiative: ini-1",
        "---",
        "Body",
      ].join("\n"),
    );
    // Retired map shape in the same workspace. It is no longer a link container:
    // buildXrefIndex ignores it entirely, so it contributes no xref issue at all.
    // Its rejection is the schema layer's job (lib/__tests__/schemas.test.ts) —
    // what matters here is that nothing is reported under a `links.<type>` label.
    writeFileSync(
      join(dir, "ADR-X-0004.md"),
      [
        "---",
        "id: ADR-X-0004",
        "doc_type: adr",
        "title: Map",
        "status: accepted",
        "initiative: ini-1",
        "links:",
        '  related: ["ADR-X-9995"]',
        "---",
        "Body",
      ].join("\n"),
    );
    // Promoted top-level fields, each with a dangling target.
    writeFileSync(
      join(dir, "ADR-X-0003.md"),
      [
        "---",
        "id: ADR-X-0003",
        "doc_type: adr",
        "title: Top-level",
        "status: accepted",
        "initiative: ini-1",
        'succeeded_by: ["ADR-X-0002", "ADR-X-9998"]',
        'resolves: ["ADR-X-9997"]',
        'refined_by: ["ADR-X-9996"]',
        "---",
        "Body",
      ].join("\n"),
    );
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function messagesFor(id: string): string[] {
    const result = validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [dir] });
    return result.issues
      .filter(i => i.id === id && i.type === "broken_id")
      .map(i => i.message)
      .sort();
  }

  it("reports a dangling ID inside a flat links array, and only that one", () => {
    expect(messagesFor("ADR-X-0001")).toEqual(["links references unknown ID: ADR-X-9999"]);
  });

  it("reports dangling succeeded_by / resolves / refined_by targets under their own field names", () => {
    expect(messagesFor("ADR-X-0003")).toEqual([
      "refined_by references unknown ID: ADR-X-9996",
      "resolves references unknown ID: ADR-X-9997",
      "succeeded_by references unknown ID: ADR-X-9998",
    ]);
  });

  it("never emits a links.<type> label — the map shape is not indexed", () => {
    expect(messagesFor("ADR-X-0004")).toEqual([]);
    const all = validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [dir] })
      .issues.map(i => i.message)
      .join("\n");
    expect(all).not.toContain("links.");
    expect(all).not.toContain("ADR-X-9995");
  });
});

describe("validateXrefsCore stale refs through the flat links list", () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "validator-staleflat-test-"));

    // Retired targets: two superseded (each naming its successor in `succeeded_by`),
    // one archived.
    writeFileSync(
      join(dir, "ADR-S-0001.md"),
      [
        "---",
        "id: ADR-S-0001",
        "doc_type: adr",
        "title: Old one",
        "status: superseded",
        "initiative: ini-1",
        'succeeded_by: ["ADR-S-0100"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "ADR-S-0002.md"),
      [
        "---",
        "id: ADR-S-0002",
        "doc_type: adr",
        "title: Old two",
        "status: superseded",
        "initiative: ini-1",
        'succeeded_by: ["ADR-S-0200"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "ADR-S-0003.md"),
      [
        "---",
        "id: ADR-S-0003",
        "doc_type: adr",
        "title: Archived",
        "status: superseded",
        "initiative: ini-1",
        "---",
        "Body",
      ].join("\n"),
    );

    // Referrer pointing at both a superseded and an archived doc.
    writeFileSync(
      join(dir, "ADR-S-0010.md"),
      [
        "---",
        "id: ADR-S-0010",
        "doc_type: adr",
        "title: Flat referrer",
        "status: accepted",
        "initiative: ini-1",
        'links: ["ADR-S-0001", "ADR-S-0003"]',
        "---",
        "Body",
      ].join("\n"),
    );
    // A referrer whose ONLY pointer is a retired map-shaped block: it contributes
    // no links at all now, so no stale_ref can be raised from it.
    writeFileSync(
      join(dir, "ADR-S-0011.md"),
      [
        "---",
        "id: ADR-S-0011",
        "doc_type: adr",
        "title: Map referrer",
        "status: accepted",
        "initiative: ini-1",
        "links:",
        '  related: ["ADR-S-0001"]',
        "---",
        "Body",
      ].join("\n"),
    );

    // Successor that still links back at the doc it replaced, via the flat list.
    writeFileSync(
      join(dir, "ADR-S-0200.md"),
      [
        "---",
        "id: ADR-S-0200",
        "doc_type: adr",
        "title: Successor",
        "status: accepted",
        "initiative: ini-1",
        'links: ["ADR-S-0002"]',
        "---",
        "Body",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "ADR-S-0100.md"),
      [
        "---",
        "id: ADR-S-0100",
        "doc_type: adr",
        "title: Other successor",
        "status: accepted",
        "initiative: ini-1",
        "---",
        "Body",
      ].join("\n"),
    );
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function issuesFor(id: string, type: string): string[] {
    const result = validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [dir] });
    return result.issues
      .filter(i => i.id === id && i.type === type)
      .map(i => i.message)
      .sort();
  }

  it("flags a superseded target reached through a flat links array", () => {
    expect(issuesFor("ADR-S-0010", "stale_ref")).toEqual([
      "links references superseded ADR-S-0001 (superseded by ADR-S-0100)",
      "links references superseded ADR-S-0003 (superseded by unknown)",
    ]);
  });

  it("raises nothing from a retired map-shaped links block", () => {
    expect(issuesFor("ADR-S-0011", "stale_ref")).toEqual([]);
    expect(issuesFor("ADR-S-0011", "self_superseded_ref")).toEqual([]);
  });

  it("names the successor when supersession is recorded as succeeded_by, not 'unknown'", () => {
    expect(issuesFor("ADR-S-0200", "self_superseded_ref")).toEqual([
      "links references ADR-S-0002, which ADR-S-0200 itself supersedes — drop it (the supersession record already captures the relationship)",
    ]);
    expect(issuesFor("ADR-S-0200", "stale_ref")).toEqual([]);
  });
});

// The traversal path (loadGraph in engine/graph.ts) refuses a graph.json whose stored
// schema version is absent or older than the engine's, because the stored edge
// DIRECTIONS changed meaning between versions. validateXrefsCore's own graph loader
// had no such guard, so an unstamped or v1 file passed straight through and validate(createEngine({ root: dir, config: presetConfig() }))
// reported against edge directions this engine no longer uses.
describe("loadGraphIndex stale-graph version guard", () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "validator-graphver-test-"));
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  function writeGraphFile(name: string, meta: unknown): string {
    const p = join(dir, name);
    const graph: Record<string, unknown> = {
      nodes: {
        "ADR-G-0001": {
          id: "ADR-G-0001",
          doc_type: "adr",
          title: "One",
          status: "accepted",
          initiative: "ini-1",
          tags: [],
          date: "2026-01-01",
          path: join(dir, "ADR-G-0001.md"),
        },
      },
      edges: [],
    };
    if (meta !== undefined) graph.meta = meta;
    writeFileSync(p, JSON.stringify(graph));
    return p;
  }

  it("refuses an UNSTAMPED graph.json (no meta at all)", () => {
    const p = writeGraphFile("no-meta.json", undefined);
    expect(() => validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { graphPath: p })).toThrow(
      /carries no schema version/,
    );
    expect(() => validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { graphPath: p })).toThrow(
      /rebuild_graph required/,
    );
  });

  it("refuses a graph.json whose meta omits schema_version", () => {
    const p = writeGraphFile("meta-no-version.json", { built_at: "2026-01-01T00:00:00Z" });
    expect(() => validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { graphPath: p })).toThrow(
      /carries no schema version/,
    );
  });

  it("refuses a v1 graph.json (older than the engine)", () => {
    const p = writeGraphFile("v1.json", { schema_version: 1, built_at: "2026-01-01T00:00:00Z" });
    expect(() => validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { graphPath: p })).toThrow(
      /built at schema v1/,
    );
    expect(() => validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { graphPath: p })).toThrow(
      /rebuild_graph required/,
    );
  });

  it("refuses a graph.json newer than the engine", () => {
    const p = writeGraphFile("v99.json", { schema_version: 99, built_at: "2026-01-01T00:00:00Z" });
    expect(() => validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { graphPath: p })).toThrow(
      /newer than this engine/,
    );
  });

  it("accepts a current-version graph.json", () => {
    const p = writeGraphFile("current.json", {
      schema_version: GRAPH_SCHEMA_VERSION,
      built_at: "2026-01-01T00:00:00Z",
    });
    expect(() =>
      validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { graphPath: p }),
    ).not.toThrow();
  });

  it("still reports a malformed file before reaching the version guard", () => {
    const p = join(dir, "malformed.json");
    writeFileSync(p, JSON.stringify({ meta: { schema_version: GRAPH_SCHEMA_VERSION } }));
    expect(() => validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { graphPath: p })).toThrow(
      /missing "nodes" or "edges"/,
    );
  });
});

describe("validateXrefsCore stale refs to any status that isn't live", () => {
  let dir: string;
  const write = (name: string, fm: string[]) =>
    writeFileSync(join(dir, `${name}.md`), ["---", ...fm, "---", "Body"].join("\n"));

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "validator-notlive-test-"));
    const base = (id: string, type: string, status: string) => [
      `id: ${id}`,
      `doc_type: ${type}`,
      `title: ${id}`,
      `status: ${status}`,
      "initiative: ini-1",
    ];
    write("ADR-N-0001", base("ADR-N-0001", "adr", "rejected"));
    write("RFC-N-0001", base("RFC-N-0001", "rfc", "resolved"));
    write("ADR-N-0002", base("ADR-N-0002", "adr", "accepted"));
    write("ADR-N-0010", [
      ...base("ADR-N-0010", "adr", "accepted"),
      'links: ["ADR-N-0001", "RFC-N-0001", "ADR-N-0002"]',
    ]);
    write("ADR-N-0011", [...base("ADR-N-0011", "adr", "rejected"), 'links: ["ADR-N-0001"]']);
  });

  function staleFor(id: string): string[] {
    const result = validateXrefsCore(createEngine({ root: dir, config: presetConfig() }), { dirs: [dir] });
    return result.issues
      .filter(i => i.id === id && i.type === "stale_ref")
      .map(i => i.message)
      .sort();
  }

  it("flags a rejected ADR and a resolved RFC in a live document's links, and not a live one", () => {
    expect(staleFor("ADR-N-0010")).toEqual([
      "links references rejected ADR-N-0001",
      "links references resolved RFC-N-0001",
    ]);
  });

  it("leaves a referrer that isn't live itself alone", () => {
    expect(staleFor("ADR-N-0011")).toEqual([]);
  });
});
