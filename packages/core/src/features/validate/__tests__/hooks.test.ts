/**
 * Instance hooks in the validation cores: a registered validate hook's
 * issues land on the document, a parse hook is exercised at validate time, a broken
 * module is reported once on its manifest, and the source-only surfaces still fail on it.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { loadHookRegistry } from "@push-based/wikiphant-host/hooks-loader.js";
import { validateSourceCore } from "../source.js";
import { validateInitiativeCore } from "../initiative.js";
import { validate } from "../run.js";
import type { HookRegistry } from "../../hooks/contract.js";

const INIT = "alpha";
let ws: TempWorkspace;
let n = 0;
const uniq = () => `hooks-${Date.now()}-${n++}.mjs`;

const MODULE = `
export default {
  evidence: {
    validate: (fm, ctx) => {
      const issues = [];
      if (typeof fm.parcel !== "string") issues.push({ severity: "error", message: "parcel is required", field: "parcel" });
      const a = ctx.attachments["a.json"];
      if (a && a.load === "eager" && a.media_type === "application/json" && a.data.kind !== "parcel") issues.push({ severity: "warning", message: "a.json is not a parcel" });
      for (const [key, rec] of Object.entries(ctx.attachments)) {
        if (rec.load === "lazy" && "data" in rec) issues.push({ severity: "error", message: key + " is lazy but carries data" });
      }
      return issues;
    },
    parse: (body, fm, ctx) => ({ zeta: 1, alpha: body.includes("## Result") ? "has-result" : "no-result", who: ctx.initiative }),
  },
  report: {
    validate: () => [{ severity: "warning", message: "report hook ran" }],
  },
};
`;

function evid(extra: Record<string, unknown> = {}) {
  return {
    doc_type: "evidence",
    id: "EVID-PROJ-0001",
    title: "An evidence",
    summary: "s",
    status: "active",
    initiative: INIT,
    date: "2026-09-07",
    tags: ["topic/x"],
    ...extra,
  };
}

async function registry(committable?: (p: string) => boolean): Promise<HookRegistry> {
  return loadHookRegistry(ws.engine, { committable });
}

beforeEach(() => {
  ws = new TempWorkspace();
});
afterEach(() => ws.cleanup());

describe("validate hooks in validateSourceCore", () => {
  it("files the hook's issues on the document, prefixed, and passes attachments through ctx", async () => {
    const file = uniq();
    const dir = ws.addInitiative(INIT, { tags: ["topic/x"], hooks: file });
    ws.writeRaw(join(dir, file), MODULE);
    ws.writeRaw(join(dir, "attachments", "a.json"), '{"kind":"building"}');
    ws.writeRaw(join(dir, "attachments", "scan.pdf"), "%PDF-1.4 stub");
    ws.writeSource(
      `${INIT}/evidence/EVID-PROJ-0001.md`,
      evid({
        attachments: ["../attachments/a.json", "../attachments/scan.pdf", { url: "https://example.com/x", key: "x" }],
      }),
    );

    const hooks = await registry();
    const r = await validateSourceCore(ws.engine, { hooks });
    const issue = r.issues.find(i => i.id === "EVID-PROJ-0001")!;
    expect(issue.errors).toEqual(["hook validate (evidence): parcel: parcel is required"]);
    expect(issue.warnings).toContain("hook validate (evidence): a.json is not a parcel");
    // No hooks passed: the same document validates without hook issues.
    const plain = await validateSourceCore(ws.engine);
    expect(plain.issues.find(i => i.id === "EVID-PROJ-0001")?.errors ?? []).toEqual([]);
  });

  it("does not warn on the attachments field and reports a missing attachment on the document", async () => {
    ws.addInitiative(INIT, { tags: ["topic/x"] });
    ws.writeSource(`${INIT}/evidence/EVID-PROJ-0001.md`, evid({ attachments: ["../attachments/nope.json"] }));
    const r = await validateSourceCore(ws.engine);
    const issue = r.issues.find(i => i.id === "EVID-PROJ-0001")!;
    expect(issue.errors).toEqual(['attachment "../attachments/nope.json": file not found']);
    expect(issue.warnings.some(w => w.includes('Non-conventional field "attachments"'))).toBe(false);
  });

  it("files long-form entry errors on the document without touching the network", async () => {
    const dir = ws.addInitiative(INIT, { tags: ["topic/x"] });
    ws.writeRaw(join(dir, "attachments", "scan.pdf"), "%PDF-1.4 stub");
    ws.writeSource(
      `${INIT}/evidence/EVID-PROJ-0001.md`,
      evid({
        attachments: [
          { path: "../attachments/scan.pdf", load: "eager" },
          { url: "https://example.invalid/never-fetched" },
          { url: "ftp://example.invalid/x", key: "f" },
          { path: "../attachments/scan.pdf", key: "scan", extra: 1 },
        ],
      }),
    );
    const r = await validateSourceCore(ws.engine);
    expect(r.issues.find(i => i.id === "EVID-PROJ-0001")!.errors).toEqual([
      'attachment "../attachments/scan.pdf": no loader for application/pdf',
      'attachment "https://example.invalid/never-fetched": url entries need a key',
      'attachment "ftp://example.invalid/x": only http and https URLs can be attached',
      'attachment "../attachments/scan.pdf": unknown key "extra"',
    ]);
  });

  it("exercises parse at validate time: a throw and nondeterminism are errors", async () => {
    const file = uniq();
    const dir = ws.addInitiative(INIT, { tags: ["topic/x"], hooks: file });
    ws.writeRaw(
      join(dir, file),
      `export default { evidence: { parse: () => ({ r: Math.random() }) }, decision: { parse: () => { throw new Error("no body"); } } };`,
    );
    ws.writeSource(`${INIT}/evidence/EVID-PROJ-0001.md`, evid());
    ws.writeSource(`${INIT}/decisions/DEC-PROJ-0001.md`, {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "A",
      status: "draft",
      initiative: INIT,
      date: "2026-09-07",
      tags: ["topic/x"],
    });
    const r = await validateSourceCore(ws.engine, { hooks: await registry() });
    expect(r.issues.find(i => i.id === "EVID-PROJ-0001")!.errors).toEqual([
      "hook parse (evidence): output differs between two runs on the same input (parse hooks must be deterministic)",
    ]);
    expect(r.issues.find(i => i.id === "DEC-PROJ-0001")!.errors).toEqual([
      "hook parse (decision) threw: Error: no body",
    ]);
  });

  it("runs a report entry on reports, which carry an initiative but live outside its directory", async () => {
    const file = uniq();
    const dir = ws.addInitiative(INIT, { tags: ["topic/x"], hooks: file });
    ws.writeRaw(join(dir, file), MODULE);
    ws.writeReport("RPT-0001-drift.md", {
      doc_type: "report",
      id: "RPT-0001",
      title: "A report",
      report_type: "drift",
      status: "open",
      date: "2026-01-01",
      reporter: "agent",
      initiative: INIT,
      related_sources: [],
    });
    const r = await validateSourceCore(ws.engine, { hooks: await registry() });
    expect(r.issues.find(i => i.id === "RPT-0001")!.warnings).toContain("hook validate (report): report hook ran");
  });

  it("runs nothing for a broken registry entry; the initiative core reports it on the manifest", async () => {
    const dir = ws.addInitiative(INIT, { tags: ["topic/x"], hooks: "missing.mjs" });
    ws.writeSource(`${INIT}/evidence/EVID-PROJ-0001.md`, evid());
    const hooks = await registry();
    expect(hooks.get(INIT)!.state).toBe("broken");
    const src = await validateSourceCore(ws.engine, { hooks });
    expect(src.issues.find(i => i.id === "EVID-PROJ-0001")?.errors ?? []).toEqual([]);
    const init = await validateInitiativeCore(ws.engine, { hooks });
    expect(init.issues).toEqual([
      {
        slug: INIT,
        file: `source/initiatives/${INIT}/initiative.json`,
        errors: [`hooks module not found: "missing.mjs" (resolved to ${join(dir, "missing.mjs")})`],
        warnings: [],
      },
    ]);
    expect(init.totalErrors).toBe(1);
  });

  it("surfaces a broken module on a source-only validate(ws.engine) run", async () => {
    ws.addInitiative(INIT, { tags: ["topic/x"], hooks: "missing.mjs" });
    const hooks = await registry();
    const r = await validate(ws.engine, "source", { hooks });
    expect(r.valid).toBe(false);
    expect(r.initiative?.issues.map(i => i.file)).toEqual([`source/initiatives/${INIT}/initiative.json`]);
    expect(r.totalErrors).toBe(1);
    // The all-target run reports the same thing exactly once, through the initiative core.
    const all = await validate(ws.engine, "all", { hooks });
    expect(all.totalErrors).toBe(1);
  });

  it("applies the committable predicate to attachments", async () => {
    const dir = ws.addInitiative(INIT, { tags: ["topic/x"] });
    ws.writeRaw(join(dir, "attachments", "a.json"), '{"kind":"parcel"}');
    ws.writeSource(`${INIT}/evidence/EVID-PROJ-0001.md`, evid({ attachments: ["../attachments/a.json"] }));
    const r = await validateSourceCore(ws.engine, { committable: () => false });
    expect(r.issues.find(i => i.id === "EVID-PROJ-0001")!.errors).toEqual([
      'attachment "../attachments/a.json": git would not commit this file (ignored or excluded)',
    ]);
  });
});
