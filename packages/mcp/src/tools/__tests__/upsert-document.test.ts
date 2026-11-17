import { describe, it, expect, afterEach } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { upsertDocumentTool } from "../upsert-document.js";
import type { ToolResult } from "../../tool-types.js";

let ws: TempWorkspace;
afterEach(() => ws?.cleanup());

const text = (r: ToolResult): string => r.content.map(c => c.text).join("\n");

function setup(): TempWorkspace {
  const w = new TempWorkspace();
  w.addInitiative("my-initiative", { prefix: "PROJ", tags: ["topic/performance", "kind/decision"] });
  w.writeSource(
    "my-initiative/decisions/DEC-PROJ-0001-caching.md",
    {
      doc_type: "decision",
      id: "DEC-PROJ-0001",
      title: "Adopt caching layer",
      summary: "We adopt a caching layer.",
      status: "accepted",
      initiative: "my-initiative",
      tags: ["topic/performance"],
      date: "2026-01-01",
      links: [],
    },
    "# DEC-PROJ-0001: Adopt caching layer\n\n## Context\n\nOld.",
  );
  return w;
}

describe("upsert_document tool", () => {
  it("previews a create by default, listing the changes and the candidate", async () => {
    ws = setup();
    const r = await upsertDocumentTool(ws.engine).handler({
      type: "decision",
      initiative: "my-initiative",
      title: "Adopt retries",
      frontmatter: { tags: ["kind/decision"] },
      sections: { Context: "Calls fail." },
      execute: false,
    });
    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toContain("🔍 Preview (dry run)");
    expect(t).toContain("**ID:** DEC-PROJ-0002 _(provisional");
    expect(t).toContain("- create DEC-PROJ-0002");
    expect(t).toContain('- replace section "Context"');
    expect(t).toContain("```markdown\n---\ndoc_type: decision\nid: DEC-PROJ-0002");
    expect(existsSync(join(ws.sourceRoot, "my-initiative/decisions/DEC-PROJ-0002-adopt-retries.md"))).toBe(false);
  });

  it("writes on execute and updates in place", async () => {
    ws = setup();
    const created = await upsertDocumentTool(ws.engine).handler({
      type: "decision",
      initiative: "my-initiative",
      title: "Adopt retries",
      frontmatter: { tags: ["kind/decision"] },
      execute: true,
    });
    expect(created.isError).toBeFalsy();
    expect(text(created)).toContain("✅ Created");
    const path = join(ws.sourceRoot, "my-initiative/decisions/DEC-PROJ-0002-adopt-retries.md");
    expect(existsSync(path)).toBe(true);

    const updated = await upsertDocumentTool(ws.engine).handler({
      id: "DEC-PROJ-0002",
      frontmatter: { summary: "Retry three times." },
      sections: { Decision: "Retry." },
      execute: true,
    });
    expect(updated.isError).toBeFalsy();
    const t = text(updated);
    expect(t).toContain("✅ Updated");
    expect(t).toContain("- set frontmatter.summary");
    expect(t).toContain('- replace section "Decision"');
    const written = readFileSync(path, "utf-8");
    expect(written).toContain('summary: "Retry three times."');
    expect(written).toContain("## Decision\n\nRetry.");
  });

  it("refuses a failing candidate as an error result and writes nothing", async () => {
    ws = setup();
    const r = await upsertDocumentTool(ws.engine).handler({
      id: "DEC-PROJ-0001",
      frontmatter: { tags: ["topic/nope"] },
      execute: true,
    });
    expect(r.isError).toBe(true);
    const t = text(r);
    expect(t).toContain("❌ Refused: 1 error(s); nothing was written");
    expect(t).toMatch(/- ❌ .*topic\/nope/);
    expect(readFileSync(join(ws.sourceRoot, "my-initiative/decisions/DEC-PROJ-0001-caching.md"), "utf-8")).toContain(
      'tags: ["topic/performance"]',
    );
  });

  it("reports a request error without a candidate", async () => {
    ws = setup();
    const r = await upsertDocumentTool(ws.engine).handler({
      id: "DEC-PROJ-0001",
      frontmatter: { status: "draft" },
      execute: false,
    });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("Upsert error: frontmatter.status cannot be set by upsert; use transition_status");
  });
});
