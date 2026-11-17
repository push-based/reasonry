import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../../engine.js";
import { expectedIdPrefix } from "../id-patterns.js";
import { presetConfig } from "@wikiphant/test-utils";

// The ID patterns are memoized per ENGINE, derived from that engine's manifests. Each
// case builds its own workspace and its own engine; nothing is shared across cases and
// nothing is reset, which is the property the engine handle exists to provide.

let tempDirs: string[] = [];

interface Spec {
  prefix?: string;
  tags?: string[];
  recommends?: string[];
}

function engineWith(initiatives: Array<[string, Spec]>) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "mcp-schema-")));
  tempDirs.push(dir);
  const srcRoot = join(dir, "source", "initiatives");
  mkdirSync(srcRoot, { recursive: true });
  for (const [slug, spec] of initiatives) {
    const idir = join(srcRoot, slug);
    mkdirSync(idir, { recursive: true });
    writeFileSync(
      join(idir, "initiative.json"),
      JSON.stringify({
        prefix: spec.prefix ?? "PROJ",
        domain: "d",
        tags: spec.tags ?? [],
        recommends: spec.recommends ?? [],
      }),
    );
  }
  return { dir, srcRoot, engine: createEngine({ root: dir, config: presetConfig() }) };
}

/** anyRoleId is a global (/g) regex — build a fresh non-global copy so lastIndex never leaks. */
const anyMatch = (re: RegExp, s: string) => new RegExp(re.source).test(s);
/** wiki source patterns are anchored /^..$/ with no /g flag → safe to reuse directly. */
const accepts = (pats: readonly RegExp[], s: string) => pats.some(p => p.test(s));

afterEach(() => {
  for (const d of tempDirs) rmSync(d, { recursive: true, force: true });
  tempDirs = [];
});

describe("anyRoleId — single initiative (PROJ)", () => {
  it("matches the initiative's decision, open question, and evidence document ids", () => {
    const re = engineWith([["my-initiative", { prefix: "PROJ" }]]).engine.idPatterns().anyRoleId;
    expect(anyMatch(re, "DEC-PROJ-0001")).toBe(true);
    expect(anyMatch(re, "Q-PROJ-0001")).toBe(true);
    expect(anyMatch(re, "EVID-PROJ-0002")).toBe(true);
  });

  it("rejects garbage, ids without a prefix, and ids for an unconfigured prefix", () => {
    const re = engineWith([["my-initiative", { prefix: "PROJ" }]]).engine.idPatterns().anyRoleId;
    expect(anyMatch(re, "garbage")).toBe(false);
    expect(anyMatch(re, "HELLO-1")).toBe(false);
    expect(anyMatch(re, "Q-0001")).toBe(false);
    expect(anyMatch(re, "DEC-OPS-0026")).toBe(false);
  });
});

describe("anyRoleId — multiple initiatives (PROJ + OPS)", () => {
  it("matches every configured prefix for every role type", () => {
    const re = engineWith([
      ["my-initiative", { prefix: "PROJ" }],
      ["other-initiative", { prefix: "OPS" }],
    ]).engine.idPatterns().anyRoleId;
    expect(anyMatch(re, "DEC-PROJ-0001")).toBe(true);
    expect(anyMatch(re, "DEC-OPS-0026")).toBe(true);
    expect(anyMatch(re, "Q-OPS-0005")).toBe(true);
    expect(anyMatch(re, "EVID-OPS-0003")).toBe(true);
    expect(anyMatch(re, "Q-PROJ-0001")).toBe(true);
    expect(anyMatch(re, "EVID-PROJ-0002")).toBe(true);
    expect(anyMatch(re, "garbage")).toBe(false);
  });
});

describe("anyRoleId — no initiatives (generic fallback)", () => {
  it("matches any well-formed prefix for the role types", () => {
    const re = engineWith([]).engine.idPatterns().anyRoleId;
    expect(anyMatch(re, "DEC-PROJ-0001")).toBe(true);
    expect(anyMatch(re, "Q-OPS-0026")).toBe(true);
    expect(anyMatch(re, "Q-0001")).toBe(false);
    expect(anyMatch(re, "garbage")).toBe(false);
  });
});

describe("anyRoleId — ID starts come from the type blocks", () => {
  it("follows a renamed start", () => {
    const { dir } = engineWith([["my-initiative", { prefix: "PROJ" }]]);
    const config = presetConfig();
    config.types.decision.id.start = "DR";
    const engine = createEngine({ root: dir, config });
    expect(anyMatch(engine.idPatterns().anyRoleId, "DR-PROJ-0001")).toBe(true);
    expect(anyMatch(engine.idPatterns().anyRoleId, "DEC-PROJ-0001")).toBe(false);
    expect(engine.idPatterns().roleId.test("DR-PROJ-0001")).toBe(true);
  });
});

describe("wikiSource — with initiatives", () => {
  it("accepts namespaced and bare named ids, and numbered ids for every prefix", () => {
    const pats = engineWith([
      ["my-initiative", { prefix: "PROJ" }],
      ["other-initiative", { prefix: "OPS" }],
    ]).engine.idPatterns().wikiSource;
    expect(accepts(pats, "my-initiative/CHARTER")).toBe(true);
    expect(accepts(pats, "other-initiative/CHARTER")).toBe(true);
    expect(accepts(pats, "my-initiative/CONTEXT-GLOSSARY")).toBe(true);
    expect(accepts(pats, "other-initiative/PLAN-ROADMAP")).toBe(true);
    expect(accepts(pats, "CHARTER")).toBe(true);
    expect(accepts(pats, "CONTEXT-GLOSSARY")).toBe(true);
    expect(accepts(pats, "DEC-PROJ-0001")).toBe(true);
    expect(accepts(pats, "DEC-OPS-0026")).toBe(true);
    expect(accepts(pats, "Q-PROJ-0013")).toBe(true);
    expect(accepts(pats, "EVID-OPS-0003")).toBe(true);
  });

  it("rejects unknown slugs, unconfigured prefixes, unprefixed ids, reports, and nonsense", () => {
    const pats = engineWith([
      ["my-initiative", { prefix: "PROJ" }],
      ["other-initiative", { prefix: "OPS" }],
    ]).engine.idPatterns().wikiSource;
    expect(accepts(pats, "unknown-initiative/CHARTER")).toBe(false);
    expect(accepts(pats, "DEC-XYZ-0001")).toBe(false);
    expect(accepts(pats, "Q-0004")).toBe(false);
    expect(accepts(pats, "RPT-PROJ-0001")).toBe(false);
    expect(accepts(pats, "totally-bogus")).toBe(false);
  });
});

describe("wikiSource — no initiatives (generic fallback)", () => {
  it("accepts bare named ids and any well-formed prefix, but nothing namespaced", () => {
    const pats = engineWith([]).engine.idPatterns().wikiSource;
    expect(accepts(pats, "CHARTER")).toBe(true);
    expect(accepts(pats, "DEC-XX-0001")).toBe(true);
    expect(accepts(pats, "CONTEXT-GLOSSARY")).toBe(true);
    expect(accepts(pats, "my-initiative/CHARTER")).toBe(false);
    expect(accepts(pats, "Q-0004")).toBe(false);
  });
});

describe("re-derivation after an on-disk prefix change", () => {
  // The DEC-KI-0003 debt this closes: the patterns were memoized on first access with
  // no reset hook. On the engine they are dropped whenever a manifest load detects a
  // change (stamp revalidation) or the manifests are invalidated explicitly.
  it("reflects a changed prefix once the manifest is re-read", () => {
    const { srcRoot, engine } = engineWith([["a", { prefix: "PROJ" }]]);
    const writePrefix = (p: string) =>
      writeFileSync(
        join(srcRoot, "a", "initiative.json"),
        JSON.stringify({ prefix: p, domain: "d", tags: [], recommends: [] }),
      );

    expect(anyMatch(engine.idPatterns().anyRoleId, "DEC-PROJ-0001")).toBe(true);
    expect(anyMatch(engine.idPatterns().anyRoleId, "DEC-OPS-0026")).toBe(false);

    // Change the prefix on disk. The memo still says PROJ until a load notices…
    writePrefix("OPS");
    expect(anyMatch(engine.idPatterns().anyRoleId, "DEC-OPS-0026")).toBe(false);
    // …a manifest load is the detection trigger (stamp revalidation drops the memo).
    expect(engine.manifest("a").config?.prefix).toBe("OPS");
    expect(anyMatch(engine.idPatterns().anyRoleId, "DEC-OPS-0026")).toBe(true);
    expect(anyMatch(engine.idPatterns().anyRoleId, "DEC-PROJ-0001")).toBe(false);

    // Explicit invalidation drops it too.
    writePrefix("NEW");
    engine.invalidateManifests();
    expect(anyMatch(engine.idPatterns().anyRoleId, "DEC-NEW-0001")).toBe(true);
  });

  it("two engines over different roots never see each other's prefixes", () => {
    const a = engineWith([["x", { prefix: "AAA" }]]).engine;
    const b = engineWith([["y", { prefix: "BBB" }]]).engine;
    expect(anyMatch(a.idPatterns().anyRoleId, "DEC-AAA-0001")).toBe(true);
    expect(anyMatch(a.idPatterns().anyRoleId, "DEC-BBB-0001")).toBe(false);
    expect(anyMatch(b.idPatterns().anyRoleId, "DEC-BBB-0001")).toBe(true);
  });
});

describe("expectedIdPrefix — the shared mint/validate derivation", () => {
  it("joins the type's ID start and the initiative's prefix", () => {
    expect(expectedIdPrefix("DEC", "ERL")).toBe("DEC-ERL");
    expect(expectedIdPrefix("Q", "ERL")).toBe("Q-ERL");
    expect(expectedIdPrefix("EVID", "ERL")).toBe("EVID-ERL");
  });
});
