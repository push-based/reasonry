/**
 * upsert_document core: create through the scaffold's minting, update by line-level
 * frontmatter merge and H2 section patching, render `data` through a `format` hook
 * with a parse round trip, and refuse every write that fails the source rules.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { loadHookRegistry } from "@push-based/wikiphant-host/hooks-loader.js";
import { parseFrontmatter } from "../../../kernel/md/frontmatter.js";
import { upsertDocument } from "../upsert.js";
import { getDocumentById } from "../store.js";

const INIT = "my-initiative";
let ws: TempWorkspace;
let n = 0;
const uniq = () => `hooks-${Date.now()}-${n++}.mjs`;

const DECISION_BODY = [
  "# DEC-PROJ-0001: Adopt caching layer",
  "",
  "## Context",
  "",
  "Old context.",
  "",
  "## Decision",
  "",
  "We cache.",
  "",
  "## Consequences",
  "",
  "Faster.",
  "",
  "## Alternatives Considered",
  "",
  "None.",
].join("\n");

function seed(extra: Record<string, unknown> = {}): string {
  ws.addInitiative(INIT, { prefix: "PROJ", tags: ["topic/performance", "kind/decision"] });
  return ws.writeSource(
    `${INIT}/decisions/DEC-PROJ-0001-caching.md`,
    {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "Adopt caching layer",
      summary: "We adopt a caching layer.",
      status: "accepted",
      initiative: INIT,
      tags: ["topic/performance"],
      owners: ["Team Alpha"],
      reviewers: ["Team Beta"],
      date: "2026-01-01",
      links: [],
      ...extra,
    },
    DECISION_BODY,
  );
}

beforeEach(() => {
  ws = new TempWorkspace();
});
afterEach(() => ws.cleanup());

describe("create", () => {
  it("previews a numbered document with merged frontmatter and filled sections, writing nothing", async () => {
    seed();
    const r = await upsertDocument(ws.engine, {
      type: "decision",
      initiative: INIT,
      title: "Adopt retries",
      frontmatter: { tags: ["kind/decision"], summary: "Retries.", owners: ["Team Alpha"] },
      sections: { Context: "Calls fail.", Decision: "Retry three times." },
    });
    expect(r.action).toBe("create");
    expect(r.id).toBe("DEC-PROJ-0002");
    expect(r.idProvisional).toBe(true);
    expect(r.executed).toBe(false);
    expect(r.errors).toEqual([]);
    expect(r.changes).toEqual([
      "create DEC-PROJ-0002",
      "add frontmatter.tags",
      "set frontmatter.summary",
      "set frontmatter.owners",
      'replace section "Context"',
      'replace section "Decision"',
    ]);
    const fm = parseFrontmatter(r.content)!;
    expect(fm).toMatchObject({
      id: "DEC-PROJ-0002",
      doc_type: "decision",
      status: "draft",
      tags: ["kind/decision"],
      summary: "Retries.",
      owners: ["Team Alpha"],
    });
    expect(r.content).toContain(
      "---\n\n# DEC-PROJ-0002: Adopt retries\n\n## Context\n\nCalls fail.\n\n## Decision\n\nRetry three times.\n\n## Consequences\n\n## Alternatives Considered\n",
    );
    expect(existsSync(r.filePath)).toBe(false);
  });

  it("writes on execute and claims the ID", async () => {
    seed();
    const r = await upsertDocument(ws.engine, {
      type: "decision",
      initiative: INIT,
      title: "Adopt retries",
      frontmatter: { tags: ["kind/decision"] },
      sections: { Context: "Calls fail." },
      execute: true,
    });
    expect(r.executed).toBe(true);
    expect(r.idProvisional).toBe(false);
    expect(r.filePath).toBe(join(ws.sourceRoot, INIT, "decisions", "DEC-PROJ-0002-adopt-retries.md"));
    expect(readFileSync(r.filePath, "utf-8")).toBe(r.content);
    // The sequence moved: the next create previews 0003.
    const next = await upsertDocument(ws.engine, { type: "decision", initiative: INIT, title: "Third" });
    expect(next.id).toBe("DEC-PROJ-0003");
  });

  it("refuses a candidate that fails the source rules and writes nothing", async () => {
    seed();
    const r = await upsertDocument(ws.engine, {
      type: "decision",
      initiative: INIT,
      title: "Bad tag",
      frontmatter: { tags: ["topic/nope"] },
      execute: true,
    });
    expect(r.executed).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.errors.join("\n")).toMatch(/topic\/nope/);
    expect(existsSync(r.filePath)).toBe(false);
  });

  it("resolves attachments for a document that does not exist yet", async () => {
    seed();
    ws.writeRaw(join(ws.sourceRoot, INIT, "attachments", "a.json"), '{"k":1}');
    const r = await upsertDocument(ws.engine, {
      type: "evidence",
      initiative: INIT,
      title: "With attachment",
      frontmatter: { attachments: ["../attachments/a.json"], tags: ["kind/decision"] },
    });
    expect(r.errors).toEqual([]);
    expect(r.content).toContain('attachments: ["../attachments/a.json"]');
  });

  it("needs type, initiative, and title", async () => {
    seed();
    await expect(upsertDocument(ws.engine, { type: "decision", initiative: INIT })).rejects.toThrow(
      "create needs type, initiative, and title",
    );
  });
});

describe("update", () => {
  it("merges frontmatter by line: sets, adds, removes, and leaves the rest verbatim", async () => {
    const path = seed({ extra_note: "keep me" });
    const before = readFileSync(path, "utf-8");
    const r = await upsertDocument(ws.engine, {
      id: "DEC-PROJ-0001",
      frontmatter: { summary: "New summary.", parcel: "P-1", extra_note: null, tags: ["topic/performance"] },
      execute: true,
    });
    expect(r.action).toBe("update");
    expect(r.errors).toEqual([]);
    expect(r.changes).toEqual(["set frontmatter.summary", "add frontmatter.parcel", "remove frontmatter.extra_note"]);
    expect(r.executed).toBe(true);
    const after = readFileSync(path, "utf-8");
    expect(after).toContain('summary: "New summary."');
    expect(after).toContain('parcel: "P-1"');
    expect(after).not.toContain("extra_note");
    // Untouched lines are byte-identical, and the body is untouched.
    for (const line of [
      'owners: ["Team Alpha"]',
      'reviewers: ["Team Beta"]',
      'date: "2026-01-01"',
      'status: "accepted"',
    ])
      expect(after).toContain(line);
    expect(after.slice(after.indexOf("# DEC-PROJ-0001"))).toBe(before.slice(before.indexOf("# DEC-PROJ-0001")));
    expect(r.warnings.some(w => w.includes("parcel"))).toBe(true);
  });

  it("patches the file as it is on disk, keeping an edit made after the documents were cached", async () => {
    const path = seed();
    await getDocumentById(ws.engine, "DEC-PROJ-0001");
    writeFileSync(path, readFileSync(path, "utf-8").replace("Old context.", "Edited outside the engine."));

    const r = await upsertDocument(ws.engine, {
      id: "DEC-PROJ-0001",
      frontmatter: { summary: "A new summary." },
      execute: true,
    });

    expect(r.executed).toBe(true);
    const after = readFileSync(path, "utf-8");
    expect(after).toContain("Edited outside the engine.");
    expect(after).toContain("A new summary.");
  });

  it("is a no-op when the document already matches the request", async () => {
    const path = seed();
    const before = readFileSync(path, "utf-8");
    const r = await upsertDocument(ws.engine, {
      id: "DEC-PROJ-0001",
      frontmatter: { summary: "We adopt a caching layer.", tags: ["topic/performance"] },
      sections: { Context: "Old context." },
      execute: true,
    });
    expect(r.changes).toEqual([]);
    expect(r.executed).toBe(false);
    expect(readFileSync(path, "utf-8")).toBe(before);
  });

  it("patches sections by heading: replace, add, remove; aliases and case are honored", async () => {
    seed();
    const r = await upsertDocument(ws.engine, {
      id: "DEC-PROJ-0001",
      sections: {
        context: "New context.",
        "Open Questions": "- Any?",
        Consequences: null,
        "Alternatives Considered": "None.",
      },
      execute: true,
    });
    expect(r.errors).toEqual([]);
    expect(r.changes).toEqual([
      'replace section "Context"',
      'add section "Open Questions"',
      'remove section "Consequences"',
    ]);
    expect(r.content.slice(r.content.indexOf("# DEC"))).toBe(
      [
        "# DEC-PROJ-0001: Adopt caching layer",
        "",
        "## Context",
        "",
        "New context.",
        "",
        "## Decision",
        "",
        "We cache.",
        "",
        "## Alternatives Considered",
        "",
        "None.",
        "",
        "## Open Questions",
        "",
        "- Any?",
        "",
      ].join("\n"),
    );
    // A removed required section is a template warning, not an error.
    expect(r.warnings.join("\n")).toMatch(/Consequences/);

    ws.writeSource(
      `${INIT}/evidence/EVID-PROJ-0001.md`,
      {
        doc_type: "evidence",
        id: "EVID-PROJ-0001",
        title: "E",
        summary: "s",
        status: "draft",
        initiative: INIT,
        tags: ["kind/decision"],
        date: "2026-01-01",
        links: [],
      },
      "# EVID-PROJ-0001: E\n\n## What this is\n\nOld.\n\n## Links\n\n- None.",
    );
    const e = await upsertDocument(ws.engine, { id: "EVID-PROJ-0001", sections: { "What This Evidence Is": "New." } });
    expect(e.changes).toEqual(['replace section "What this is"']);
    expect(e.content).toContain("## What this is\n\nNew.\n\n## Links");
  });

  it("retitles the frontmatter and the H1 together", async () => {
    seed();
    const r = await upsertDocument(ws.engine, { id: "DEC-PROJ-0001", title: "Adopt a cache", execute: true });
    expect(r.changes).toEqual(["set frontmatter.title"]);
    expect(r.content).toContain('title: "Adopt a cache"');
    expect(r.content).toContain("# DEC-PROJ-0001: Adopt a cache\n");
  });

  it("refuses immutable keys, mixed body inputs, and unknown ids", async () => {
    seed();
    await expect(
      upsertDocument(ws.engine, { id: "DEC-PROJ-0001", frontmatter: { status: "proposed" } }),
    ).rejects.toThrow("frontmatter.status cannot be set by upsert; use transition_status");
    await expect(
      upsertDocument(ws.engine, { id: "DEC-PROJ-0001", frontmatter: { initiative: "other" } }),
    ).rejects.toThrow("frontmatter.initiative cannot be set by upsert");
    await expect(upsertDocument(ws.engine, { id: "DEC-PROJ-0001", sections: {}, data: {} })).rejects.toThrow(
      "pass sections or data, not both",
    );
    await expect(upsertDocument(ws.engine, { id: "DEC-PROJ-0001", type: "decision" })).rejects.toThrow(
      "type and initiative apply to create only",
    );
    await expect(upsertDocument(ws.engine, { id: "DEC-PROJ-0009" })).rejects.toThrow(
      "Document not found: DEC-PROJ-0009",
    );
  });
});

describe("format hook", () => {
  const MODULE = `
export default {
  evidence: {
    validate: (fm) => fm.reject ? [{ severity: "error", message: "rejected by hook", field: "reject" }] : [],
    parse: (body) => ({
      visits: [...body.matchAll(/^\\| (\\d{4}-\\d{2}-\\d{2}) \\| (.+?) \\|$/gm)].map(m => ({ date: m[1], note: m[2] })),
    }),
    format: (data) => [
      "## What This Evidence Is", "", "Visits.", "", "## Result", "", "| Date | Note |", "| --- | --- |",
      ...data.visits.map(v => "| " + v.date + " | " + v.note + " |"), "", "## Links", "", "- None.",
    ].join("\\n"),
  },
};
`;

  async function seedHooks(): Promise<ReturnType<typeof loadHookRegistry>> {
    const file = uniq();
    const dir = ws.addInitiative(INIT, { prefix: "PROJ", tags: ["kind/decision"], hooks: file });
    ws.writeRaw(join(dir, file), MODULE);
    return loadHookRegistry(ws.engine);
  }

  it("renders data through format, checks the parse round trip, and writes the result", async () => {
    const hooks = await seedHooks();
    const data = {
      visits: [
        { date: "2026-09-01", note: "Boundary walked" },
        { date: "2026-09-03", note: "Marker replaced" },
      ],
    };
    const r = await upsertDocument(ws.engine, {
      type: "evidence",
      initiative: INIT,
      title: "Parcel survey",
      frontmatter: { tags: ["kind/decision"] },
      data,
      hooks,
      execute: true,
    });
    expect(r.errors).toEqual([]);
    expect(r.changes).toContain("format body from data (hook format (evidence))");
    expect(readFileSync(r.filePath, "utf-8")).toContain(
      "---\n\n# EVID-PROJ-0001: Parcel survey\n\n## What This Evidence Is\n\nVisits.\n\n## Result\n\n| Date | Note |\n| --- | --- |\n| 2026-09-01 | Boundary walked |\n| 2026-09-03 | Marker replaced |\n\n## Links\n\n- None.\n",
    );

    // The same data again is a no-op.
    const again = await upsertDocument(ws.engine, { id: "EVID-PROJ-0001", data, hooks, execute: true });
    expect(again.changes).toEqual([]);
    expect(again.executed).toBe(false);
  });

  it("refuses when the round trip differs, when no format hook exists, and when validate rejects", async () => {
    const hooks = await seedHooks();
    const lossy = await upsertDocument(ws.engine, {
      type: "evidence",
      initiative: INIT,
      title: "Lossy",
      data: { visits: [], extra: 1 },
      hooks,
      execute: true,
    });
    expect(lossy.executed).toBe(false);
    expect(lossy.errors).toEqual([
      "hook format (evidence): parse does not return the data that was formatted (round trip differs)",
    ]);

    const none = await upsertDocument(ws.engine, {
      type: "decision",
      initiative: INIT,
      title: "No hook",
      data: { a: 1 },
      hooks,
    });
    expect(none.errors).toEqual([
      `no format hook is registered for decision in "${INIT}"; pass sections instead of data`,
    ]);

    const rejected = await upsertDocument(ws.engine, {
      type: "evidence",
      initiative: INIT,
      title: "Rejected",
      frontmatter: { reject: true },
      data: { visits: [] },
      hooks,
      execute: true,
    });
    expect(rejected.executed).toBe(false);
    expect(rejected.errors).toEqual(["hook validate (evidence): reject: rejected by hook"]);
    expect(existsSync(rejected.filePath)).toBe(false);
  });

  it("refuses to run while a hook module is broken", async () => {
    ws.addInitiative(INIT, { prefix: "PROJ", tags: [], hooks: "missing.mjs" });
    const hooks = await loadHookRegistry(ws.engine);
    await expect(upsertDocument(ws.engine, { type: "decision", initiative: INIT, title: "X", hooks })).rejects.toThrow(
      /Cannot upsert while a hook module is broken — my-initiative: hooks module not found/,
    );
  });
});
