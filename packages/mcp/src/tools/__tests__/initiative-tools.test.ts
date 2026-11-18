import { describe, it, expect, afterEach } from "vitest";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@push-based/wikiphant-test-utils";
import { recoverInitiativeTool } from "../recover-initiative.js";
import { validateTool } from "../validate.js";
import type { ToolResult } from "../../tool-types.js";

// Handler-level coverage for the two initiative tool surfaces:
// - recover_initiative (a new mutation tool)
// - validate's `target: "initiative"` rendering branch
// The engine cores are covered elsewhere; here we drive the thin MCP wrappers
// directly with a plain args object, matching the house pattern in tools-extra.test.ts.

let ws: TempWorkspace;
afterEach(() => ws?.cleanup());

/** Join every text block of a tool result. */
function text(r: ToolResult): string {
  return r.content.map(c => c.text).join("\n");
}

function manifestPath(w: TempWorkspace, slug: string): string {
  return join(w.sourceRoot, slug, "initiative.json");
}

// ── recover_initiative tool ──────────────────────────────────────────────────

describe("recover_initiative tool", () => {
  it("previews (dry-run) a manifest for a manifest-less initiative without writing", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("legacy", { prefix: "LEG" });
    rmSync(manifestPath(ws, "legacy")); // make it manifest-less
    ws.reset();

    const r = await recoverInitiativeTool(ws.engine).handler({
      slug: "legacy",
      domain: "d",
      prefix: "LEG",
      execute: false,
    });
    const out = text(r);

    expect(r.isError).toBeFalsy();
    expect(out).toContain("Preview (dry run)");
    expect(out).toContain("```json");
    // Dry-run must not touch disk.
    expect(existsSync(manifestPath(ws, "legacy"))).toBe(false);
  });

  it("writes the manifest on execute", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("legacy", { prefix: "LEG" });
    rmSync(manifestPath(ws, "legacy"));
    ws.reset();

    const r = await recoverInitiativeTool(ws.engine).handler({
      slug: "legacy",
      domain: "d",
      prefix: "LEG",
      execute: true,
    });
    expect(r.isError).toBeFalsy();
    expect(text(r)).toContain("Wrote");
    expect(existsSync(manifestPath(ws, "legacy"))).toBe(true);
  });

  it("refuses to overwrite a valid manifest (isError)", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("healthy", { prefix: "OK", tags: ["topic/x"] });

    const r = await recoverInitiativeTool(ws.engine).handler({ slug: "healthy", domain: "d", execute: false });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/already valid/);
  });

  it("reports an unknown initiative as an error", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("healthy");

    const r = await recoverInitiativeTool(ws.engine).handler({ slug: "ghost", domain: "d", execute: false });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/Unknown initiative/);
  });
});

// ── validate tool: target "initiative" rendering ─────────────────────────────

describe("validate tool — initiative target", () => {
  it("renders the Initiative Manifest Issues section for a corrupt manifest", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("broken");
    ws.writeRaw(manifestPath(ws, "broken"), "{ not valid json");
    ws.reset();

    const r = await validateTool(ws.engine).handler({ target: "initiative", strict: false });
    const out = text(r);

    expect(out).toContain("Initiative Manifest Issues");
    expect(out).toContain("**Valid:** No");
  });

  it("reports clean when all manifests are valid", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("healthy", { prefix: "OK" });

    const r = await validateTool(ws.engine).handler({ target: "initiative", strict: false });
    const out = text(r);

    expect(out).toContain("**Valid:** Yes");
    expect(out).not.toContain("Initiative Manifest Issues");
  });
});
