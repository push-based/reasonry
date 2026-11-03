import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { validateInitiativeCore } from "../initiative.js";
import { validate } from "../run.js";
import { charterFile, INITIATIVE_CONFIG_FILE } from "../../../kernel/config/layout.js";
import { TempWorkspace } from "@docs-mcp/test-utils";

// validateInitiativeCore (RFC-KI-0009 Option A) is the read-only manifest core.
// It reports: JSON/type errors that the loader would otherwise swallow, typo-key
// warnings that `.passthrough()` hides, and the absent-manifest / no-charter-prefix
// degrade. Driven against a real on-disk config-driven workspace via TempWorkspace.
//
// CRITICAL: the manifest loader caches per-slug. After mutating a manifest on disk
// mid-test we call ws.reset() (clears the cache) before asserting.

let ws: TempWorkspace;

beforeEach(() => {
  ws = new TempWorkspace();
});

afterEach(() => ws.cleanup());

/** Overwrite an initiative's manifest with raw content, then drop cached singletons. */
function writeManifest(slug: string, raw: string): void {
  ws.writeRaw(join(ws.sourceRoot, slug, INITIATIVE_CONFIG_FILE), raw);
  ws.reset();
}

/** Remove an initiative's manifest from disk, then drop cached singletons. */
function removeManifest(slug: string): void {
  rmSync(join(ws.sourceRoot, slug, INITIATIVE_CONFIG_FILE), { force: true });
  ws.reset();
}

const issueFor = (result: { issues: Array<{ slug: string; errors: string[]; warnings: string[] }> }, slug: string) =>
  result.issues.find(i => i.slug === slug);

describe("validateInitiativeCore", () => {
  it("reports no issues for a valid manifest", async () => {
    ws.addInitiative("my-initiative", {
      adr_prefix: "ADR-PROJ",
      tags: ["topic/x"],
      recommends: ["summary"],
    });

    const result = await validateInitiativeCore(ws.engine);

    expect(result.totalInitiatives).toBe(1);
    expect(result.totalErrors).toBe(0);
    expect(result.totalWarnings).toBe(0);
    expect(issueFor(result, "my-initiative")).toBeUndefined();
  });

  it("flags malformed JSON as an error", async () => {
    ws.addInitiative("my-initiative");
    writeManifest("my-initiative", "{ not json");

    const result = await validateInitiativeCore(ws.engine);

    const issue = issueFor(result, "my-initiative");
    expect(issue).toBeDefined();
    expect(result.totalErrors).toBeGreaterThanOrEqual(1);
    expect(issue!.errors.length).toBeGreaterThanOrEqual(1);
    expect(issue!.errors.some(e => e.includes("invalid JSON"))).toBe(true);
  });

  it("flags a JSON array manifest as an error (must be a JSON object)", async () => {
    ws.addInitiative("my-initiative");
    writeManifest("my-initiative", "[1,2,3]");

    const result = await validateInitiativeCore(ws.engine);

    const issue = issueFor(result, "my-initiative");
    expect(issue).toBeDefined();
    expect(issue!.errors.some(e => e.includes("must be a JSON object"))).toBe(true);
  });

  it("flags a JSON string manifest as an error (must be a JSON object)", async () => {
    ws.addInitiative("my-initiative");
    writeManifest("my-initiative", '"a string"');

    const result = await validateInitiativeCore(ws.engine);

    const issue = issueFor(result, "my-initiative");
    expect(issue).toBeDefined();
    expect(issue!.errors.some(e => e.includes("must be a JSON object"))).toBe(true);
  });

  it("flags a schema type violation as an error", async () => {
    ws.addInitiative("my-initiative");
    writeManifest("my-initiative", JSON.stringify({ tags: "not-an-array" }));

    const result = await validateInitiativeCore(ws.engine);

    const issue = issueFor(result, "my-initiative");
    expect(issue).toBeDefined();
    expect(issue!.errors.length).toBeGreaterThanOrEqual(1);
    // Loader diagnostic format is `<path>: <zod message>` — names the offending key.
    expect(issue!.errors.some(e => e.includes("tags"))).toBe(true);
  });

  it("warns on a typo key and suggests the intended key (tag -> tags)", async () => {
    ws.addInitiative("my-initiative");
    // A misspelled key parses valid under .passthrough() — no JSON/type error.
    writeManifest("my-initiative", JSON.stringify({ tag: ["x"], adr_prefix: "ADR-PROJ" }));

    const result = await validateInitiativeCore(ws.engine);

    const issue = issueFor(result, "my-initiative");
    expect(issue).toBeDefined();
    // The point of the check: .passthrough() hides the typo, so it is NOT an error.
    expect(issue!.errors).toEqual([]);
    expect(issue!.warnings.length).toBeGreaterThanOrEqual(1);
    expect(issue!.warnings.some(w => w.includes('Unknown key "tag"'))).toBe(true);
    expect(issue!.warnings.some(w => w.includes('did you mean "tags"'))).toBe(true);
  });

  it("warns on a typo key and suggests the intended key (recommend -> recommends)", async () => {
    ws.addInitiative("my-initiative");
    writeManifest("my-initiative", JSON.stringify({ recommend: ["summary"] }));

    const result = await validateInitiativeCore(ws.engine);

    const issue = issueFor(result, "my-initiative");
    expect(issue).toBeDefined();
    expect(issue!.errors).toEqual([]);
    expect(issue!.warnings.some(w => w.includes('Unknown key "recommend"'))).toBe(true);
    expect(issue!.warnings.some(w => w.includes('did you mean "recommends"'))).toBe(true);
  });

  it("reports clean when the manifest is absent but the charter has an adr_prefix", async () => {
    ws.addInitiative("my-initiative");
    removeManifest("my-initiative");
    // Charter supplies the adr_prefix → the absent manifest is a legitimate degrade.
    ws.writeRaw(charterFile(ws.sourceRoot, "my-initiative"), "---\nadr_prefix: ADR-PROJ\n---\n\n# Charter\n");
    ws.reset();

    const result = await validateInitiativeCore(ws.engine);

    expect(result.totalErrors).toBe(0);
    expect(result.totalWarnings).toBe(0);
    expect(issueFor(result, "my-initiative")).toBeUndefined();
  });

  it("does not treat a directory with no manifest and no charter as an initiative", async () => {
    ws.addInitiative("my-initiative");
    removeManifest("my-initiative"); // no charter written → not a self-declared initiative

    const result = await validateInitiativeCore(ws.engine);

    // Neither a manifest nor a charter → not an initiative (OQ5); it is skipped, not warned.
    expect(issueFor(result, "my-initiative")).toBeUndefined();
    expect(result.totalInitiatives).toBe(0);
  });
});

describe("validate() orchestrator wiring", () => {
  it('validate("initiative") runs ONLY the initiative core', async () => {
    ws.addInitiative("my-initiative", { adr_prefix: "ADR-PROJ" });

    const result = await validate(ws.engine, "initiative");

    expect(result.initiative).toBeDefined();
    expect(result.source).toBeUndefined();
    expect(result.wiki).toBeUndefined();
    expect(result.xrefs).toBeUndefined();
  });

  it('validate("all") includes initiative errors and populates result.initiative', async () => {
    ws.addInitiative("broken-init");
    writeManifest("broken-init", "{ not json");

    // Sanity: the initiative core alone sees the error.
    const initOnly = await validate(ws.engine, "initiative");
    expect(initOnly.initiative!.totalErrors).toBeGreaterThanOrEqual(1);

    const all = await validate(ws.engine, "all");
    expect(all.initiative).toBeDefined();
    expect(all.initiative!.totalErrors).toBeGreaterThanOrEqual(1);
    // The initiative error is folded into the aggregate and flips valid to false.
    expect(all.totalErrors).toBeGreaterThanOrEqual(1);
    expect(all.valid).toBe(false);
  });
});
