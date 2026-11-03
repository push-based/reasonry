import { describe, it, expect, afterEach } from "vitest";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { TempWorkspace } from "@docs-mcp/test-utils";
import { charterFile } from "../layout.js";
import type { InitiativeConfigLoad } from "../manifest.js";
import { validateSourceFrontmatter } from "../../../features/validate/source-schema.js";
import { scaffoldDocument } from "../../../features/documents/scaffold.js";

// RFC-KI-0009 Option B — harden the manifest loader + stop silently disabling the
// tag gate. The loader now distinguishes *absent* (a legitimate, by-design degrade)
// from *present-but-invalid* (corruption that must be surfaced). The value path is
// unchanged (no throw), so the diagnostic is a side-channel; two runtime consumers
// (schemas tag gate, mutator scaffold) now react to state === "invalid".

let ws: TempWorkspace;
afterEach(() => ws?.cleanup());

// ── Cache-reset footgun helpers ──────────────────────────────────────────────
// engine.manifest caches per slug. writeRaw / rmSync change the manifest
// on disk but do NOT touch the cache, so every mutation below is paired with a
// ws.reset() (addInitiative already resets on its own). Skip the reset and the
// loader hands back a stale cached result.

/** Overwrite an initiative's manifest with raw bytes, then drop caches. */
function corruptManifest(slug: string, raw: string): void {
  ws.writeRaw(join(ws.sourceRoot, slug, "initiative.json"), raw);
  ws.reset();
}

/** Remove an initiative's manifest, then drop caches. */
function removeManifest(slug: string): void {
  rmSync(join(ws.sourceRoot, slug, "initiative.json"), { force: true });
  ws.reset();
}

/** Write a charter carrying an adr_prefix — the loader's charter-fallback source. */
function writeCharter(slug: string, adrPrefix: string): void {
  ws.writeRaw(
    charterFile(ws.sourceRoot, slug),
    `---\ntitle: "Charter"\nadr_prefix: "${adrPrefix}"\n---\n\n# Charter\n`,
  );
  ws.reset();
}

/** A frontmatter object for an otherwise-valid ADR (a TAGS-required type). */
function adrDoc(initiative: string, tags: string[]): Record<string, unknown> {
  return {
    doc_type: "adr",
    id: "ADR-PROJ-9999",
    title: "Test decision",
    status: "accepted",
    initiative,
    date: "2026-07-13",
    owners: ["team"],
    reviewers: ["rev"],
    links: [],
    summary: "s",
    tags,
  };
}

// ── loadInitiativeConfigResult state machine ─────────────────────────────────

describe("loadInitiativeConfigResult state machine", () => {
  it("1. valid manifest → state 'valid', config populated, no diagnostics", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", {
      adr_prefix: "ADR-PROJ",
      tags: ["topic/x", "kind/decision"],
      recommends: ["summary"],
    });

    const r = ws.engine.manifest("my-initiative");
    expect(r.state).toBe("valid");
    expect(r.diagnostics).toEqual([]);
    expect(r.config).not.toBeNull();
    expect(r.config?.adr_prefix).toBe("ADR-PROJ");
    expect(r.config?.tags).toEqual(["topic/x", "kind/decision"]);
  });

  it("2. absent manifest + charter adr_prefix → 'absent', config from charter, no diagnostics", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    removeManifest("my-initiative");
    writeCharter("my-initiative", "ADR-CHART");

    const r = ws.engine.manifest("my-initiative");
    expect(r.state).toBe("absent");
    expect(r.diagnostics).toEqual([]);
    expect(r.config).not.toBeNull();
    expect(r.config?.adr_prefix).toBe("ADR-CHART");
  });

  it("3. absent manifest + no charter → 'absent', config null, no diagnostics", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    removeManifest("my-initiative"); // addInitiative writes no charter

    const r = ws.engine.manifest("my-initiative");
    expect(r.state).toBe("absent");
    expect(r.diagnostics).toEqual([]);
    expect(r.config).toBeNull();
  });

  it("4. malformed JSON → 'invalid', diagnostics mention JSON, degrades to charter fallback (no throw)", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    writeCharter("my-initiative", "ADR-CHART"); // fallback source present
    corruptManifest("my-initiative", "{ not valid json ][");

    let r!: InitiativeConfigLoad;
    expect(() => {
      r = ws.engine.manifest("my-initiative");
    }).not.toThrow();
    expect(r.state).toBe("invalid");
    expect(r.diagnostics.length).toBeGreaterThan(0);
    expect(r.diagnostics.some(d => /json/i.test(d))).toBe(true);
    // Value still degrades to the charter fallback rather than throwing.
    expect(r.config).not.toBeNull();
    expect(r.config?.adr_prefix).toBe("ADR-CHART");
  });

  it("5. schema violation ({tags:'nope'}) → 'invalid', diagnostics non-empty", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    corruptManifest("my-initiative", JSON.stringify({ tags: "nope" }));

    const r = ws.engine.manifest("my-initiative");
    expect(r.state).toBe("invalid");
    expect(r.diagnostics.length).toBeGreaterThan(0);
    expect(r.diagnostics.some(d => /tags/.test(d))).toBe(true);
  });

  it("6. non-object ([1,2]) → 'invalid', diagnostics mention object", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    corruptManifest("my-initiative", JSON.stringify([1, 2]));

    const r = ws.engine.manifest("my-initiative");
    expect(r.state).toBe("invalid");
    expect(r.diagnostics.length).toBeGreaterThan(0);
    expect(r.diagnostics.some(d => /object/i.test(d))).toBe(true);
  });
});

// ── Backward-compat of the loadInitiativeConfig wrapper (the "no throw" design) ─

describe("loadInitiativeConfig wrapper never throws", () => {
  it("7a. invalid manifest with a charter → returns the degraded fallback config (no throw)", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    writeCharter("my-initiative", "ADR-CHART");
    corruptManifest("my-initiative", "{ broken");

    let cfg: unknown = "unset";
    expect(() => {
      cfg = ws.engine.manifestConfig("my-initiative");
    }).not.toThrow();
    expect(cfg).not.toBeNull();
    // Identical degraded value to the result-shaped API's .config.
    expect(cfg).toEqual(ws.engine.manifest("my-initiative").config);
  });

  it("7b. invalid manifest with no charter → returns null (no throw)", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    corruptManifest("my-initiative", "{ broken"); // no charter written

    let cfg: unknown = "unset";
    expect(() => {
      cfg = ws.engine.manifestConfig("my-initiative");
    }).not.toThrow();
    expect(cfg).toBeNull();
  });
});

// ── Tag gate is no longer silent (schemas.validateSourceFrontmatter) ──────────

describe("tag gate reacts to manifest state", () => {
  it("8. invalid manifest → ERROR that the manifest is invalid (gate no longer silently off)", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/x"] });
    corruptManifest("my-initiative", "{ broken json");

    const { errors } = validateSourceFrontmatter(ws.engine, adrDoc("my-initiative", ["topic/x"]), "test.md", {
      validInitiatives: ["my-initiative"],
    });
    expect(errors.some(e => e.includes("manifest (initiative.json) is invalid"))).toBe(true);
  });

  it("9. absent manifest → NO manifest-invalid error; tags pass through unconstrained", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    removeManifest("my-initiative"); // legitimately unconstrained

    const { errors } = validateSourceFrontmatter(
      ws.engine,
      adrDoc("my-initiative", ["any/tag", "free-form"]),
      "test.md",
      { validInitiatives: ["my-initiative"] },
    );
    // The key contrast: invalid is loud (test 8), absent is quiet.
    expect(errors.some(e => e.includes("manifest (initiative.json) is invalid"))).toBe(false);
    expect(errors.some(e => /Invalid tag/.test(e))).toBe(false);
    expect(errors).toEqual([]); // otherwise-valid doc, unconstrained tags
  });

  it("10. valid manifest still rejects an out-of-vocab tag (sanity)", () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/allowed"] });

    const { errors } = validateSourceFrontmatter(
      ws.engine,
      adrDoc("my-initiative", ["topic/not-in-vocab"]),
      "test.md",
      { validInitiatives: ["my-initiative"] },
    );
    expect(errors.some(e => /Invalid tag "topic\/not-in-vocab"/.test(e))).toBe(true);
  });
});

// ── Scaffold refusal (mutator) ───────────────────────────────────────────────

describe("scaffoldDocument reacts to manifest state", () => {
  it("11. invalid manifest → REJECTS before writing (execute:false still throws)", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/x"] });
    corruptManifest("my-initiative", "{ broken");

    await expect(
      scaffoldDocument(ws.engine, { type: "adr", initiative: "my-initiative", title: "Should refuse", execute: false }),
    ).rejects.toThrow(/initiative\.json is invalid/);
  });

  it("12a. valid manifest → scaffolds normally", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ", tags: ["topic/x"] });

    const r = await scaffoldDocument(ws.engine, {
      type: "adr",
      initiative: "my-initiative",
      title: "Works",
      execute: false,
    });
    expect(r.id).toMatch(/^ADR-PROJ-\d{4}$/);
    expect(r.executed).toBe(false);
  });

  it("12b. absent manifest with charter adr_prefix → scaffolds normally", async () => {
    ws = new TempWorkspace();
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });
    removeManifest("my-initiative");
    writeCharter("my-initiative", "ADR-CHART");

    const r = await scaffoldDocument(ws.engine, {
      type: "adr",
      initiative: "my-initiative",
      title: "Works absent",
      execute: false,
    });
    expect(r.id).toMatch(/^ADR-CHART-\d{4}$/);
    expect(r.executed).toBe(false);
  });
});
