import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@docs-mcp/test-utils";

// ─────────────────────────────────────────────────────────────────────────────
// Stamp-based revalidation of the per-slug manifest cache.
//
// The MCP server is a long-lived process; before this, an initiative.json edit
// (or a charter adr_prefix edit on the degrade path) stayed invisible until
// relaunch. Every test here mutates the disk WITHOUT clearing the cache and
// asserts the next load sees the change. Rewritten fixtures deliberately differ
// in byte length so the size half of the `mtimeMs:size` stamp guarantees
// detection even on a coarse-mtime filesystem.
// ─────────────────────────────────────────────────────────────────────────────

let ws: TempWorkspace;

beforeEach(() => {
  ws = new TempWorkspace();
});

afterEach(() => ws?.cleanup());

function manifestPath(slug: string): string {
  return join(ws.sourceRoot, slug, "initiative.json");
}

function writeManifest(slug: string, body: Record<string, unknown>): void {
  ws.writeRaw(manifestPath(slug), JSON.stringify(body, null, 2));
}

/** anyAdr carries the /g flag — use match(), which ignores lastIndex, not test(). */
function anyAdrMatches(id: string): boolean {
  return id.match(ws.engine.idPatterns().anyAdr) !== null;
}

describe("initiative config — stamp revalidation", () => {
  it("picks up an edited manifest without any cache clear", () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/a"] });
    expect(ws.engine.manifestConfig("my-initiative")?.tags).toEqual(["topic/a"]);

    writeManifest("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/a", "topic/bb"], recommends: [] });
    expect(ws.engine.manifestConfig("my-initiative")?.tags).toEqual(["topic/a", "topic/bb"]);
  });

  it("detects manifest deletion (present → absent)", () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/a"] });
    expect(ws.engine.manifest("my-initiative").state).toBe("valid");

    rmSync(manifestPath("my-initiative"));
    const after = ws.engine.manifest("my-initiative");
    expect(after.state).toBe("absent");
    expect(after.config).toBeNull(); // no charter fallback either
  });

  it("detects manifest creation (absent → present)", () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    rmSync(manifestPath("my-initiative"));
    ws.reset(); // start this scenario from a cold cache

    expect(ws.engine.manifest("my-initiative").state).toBe("absent");

    writeManifest("my-initiative", { adr_prefix: "ADR-PROJ", tags: [], recommends: [] });
    expect(ws.engine.manifest("my-initiative").state).toBe("valid");
  });

  it("re-reads a charter-derived adr_prefix while the manifest is absent", () => {
    const dir = join(ws.sourceRoot, "my-initiative", "context");
    mkdirSync(dir, { recursive: true });
    ws.writeRaw(join(dir, "charter.md"), "adr_prefix: ADR-AAA\n");

    const first = ws.engine.manifest("my-initiative");
    expect(first.state).toBe("absent");
    expect(first.config?.adr_prefix).toBe("ADR-AAA");

    ws.writeRaw(join(dir, "charter.md"), "adr_prefix: ADR-BBBB\n");
    expect(ws.engine.manifest("my-initiative").config?.adr_prefix).toBe("ADR-BBBB");
  });

  it("a detected manifest change re-derives the ID-pattern caches", () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    expect(anyAdrMatches("ADR-PROJ-0001")).toBe(true);

    writeManifest("my-initiative", { adr_prefix: "ADR-OPSX", tags: [], recommends: [] });
    // The config load is the detection trigger; no explicit clearIdPatternCache().
    ws.engine.manifestConfig("my-initiative");
    expect(anyAdrMatches("ADR-OPSX-0001")).toBe(true);
    expect(anyAdrMatches("ADR-PROJ-0001")).toBe(false);
  });

  it("invalidateManifests alone refreshes the pattern caches (the recover_initiative path)", () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    expect(anyAdrMatches("ADR-PROJ-0001")).toBe(true);

    writeManifest("my-initiative", { adr_prefix: "ADR-OPSX", tags: [], recommends: [] });
    // recover_initiative rewrites the manifest and calls only this; the invalidation
    // listeners must carry the drop through to the ID-pattern caches.
    ws.engine.invalidateManifests();
    expect(anyAdrMatches("ADR-OPSX-0001")).toBe(true);
    expect(anyAdrMatches("ADR-PROJ-0001")).toBe(false);
  });
});
