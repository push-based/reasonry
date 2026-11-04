import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEngine } from "../../engine.js";
import { adrPrefixInfix, expectedIdPrefix } from "../id-patterns.js";
import { presetConfig } from "@docs-mcp/test-utils";

// The ID patterns are memoized per ENGINE, derived from that engine's manifests. Each
// case builds its own workspace and its own engine; nothing is shared across cases and
// nothing is reset, which is the property the engine handle exists to provide.

let tempDirs: string[] = [];

interface Spec {
  adr_prefix?: string;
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
        adr_prefix: spec.adr_prefix ?? "ADR-PROJ",
        tags: spec.tags ?? [],
        recommends: spec.recommends ?? [],
      }),
    );
  }
  return { dir, srcRoot, engine: createEngine({ root: dir, config: presetConfig() }) };
}

/** anyAdr is a global (/g) regex — build a fresh non-global copy so lastIndex never leaks. */
const anyMatch = (re: RegExp, s: string) => new RegExp(re.source).test(s);
/** wiki source patterns are anchored /^..$/ with no /g flag → safe to reuse directly. */
const accepts = (pats: readonly RegExp[], s: string) => pats.some(p => p.test(s));

afterEach(() => {
  for (const d of tempDirs) rmSync(d, { recursive: true, force: true });
  tempDirs = [];
});

describe("anyAdr — single initiative (ADR-PROJ)", () => {
  it("matches the initiative's ADR/RFC/EVID ids and plain RFC/EVID ids", () => {
    const re = engineWith([["my-initiative", { adr_prefix: "ADR-PROJ" }]]).engine.idPatterns().anyAdr;
    expect(anyMatch(re, "ADR-PROJ-0001")).toBe(true);
    expect(anyMatch(re, "RFC-PROJ-0001")).toBe(true);
    expect(anyMatch(re, "EVID-PROJ-0002")).toBe(true);
    expect(anyMatch(re, "RFC-0001")).toBe(true);
    expect(anyMatch(re, "EVID-0002")).toBe(true);
  });

  it("rejects garbage and ids for an unconfigured prefix", () => {
    const re = engineWith([["my-initiative", { adr_prefix: "ADR-PROJ" }]]).engine.idPatterns().anyAdr;
    expect(anyMatch(re, "garbage")).toBe(false);
    expect(anyMatch(re, "HELLO-1")).toBe(false);
    expect(anyMatch(re, "ADR-OPS-0026")).toBe(false);
  });
});

describe("anyAdr — multiple initiatives (ADR-PROJ + ADR-OPS)", () => {
  it("matches every configured prefix, and every prefix's namespaced RFC/EVID ids", () => {
    const re = engineWith([
      ["my-initiative", { adr_prefix: "ADR-PROJ" }],
      ["other-initiative", { adr_prefix: "ADR-OPS" }],
    ]).engine.idPatterns().anyAdr;
    expect(anyMatch(re, "ADR-PROJ-0001")).toBe(true);
    expect(anyMatch(re, "ADR-OPS-0026")).toBe(true);
    expect(anyMatch(re, "RFC-0001")).toBe(true);
    expect(anyMatch(re, "garbage")).toBe(false);
    // The optional "-" is grouped around the whole alternation, so every infix matches.
    expect(anyMatch(re, "RFC-OPS-0005")).toBe(true);
    expect(anyMatch(re, "EVID-OPS-0003")).toBe(true);
    expect(anyMatch(re, "RFC-PROJ-0001")).toBe(true);
    expect(anyMatch(re, "EVID-PROJ-0002")).toBe(true);
    expect(anyMatch(re, "ADR-PROJ-0007")).toBe(true);
  });
});

describe("anyAdr — no initiatives (generic fallback)", () => {
  it("uses generic ADR/RFC/EVID patterns", () => {
    const re = engineWith([]).engine.idPatterns().anyAdr;
    expect(anyMatch(re, "ADR-PROJ-0001")).toBe(true);
    expect(anyMatch(re, "ADR-OPS-0026")).toBe(true);
    expect(anyMatch(re, "RFC-0001")).toBe(true);
    expect(anyMatch(re, "EVID-0002")).toBe(true);
    expect(anyMatch(re, "RFC-PROJ-0001")).toBe(false);
    expect(anyMatch(re, "garbage")).toBe(false);
  });
});

describe("wikiSource — with initiatives", () => {
  it("accepts namespaced + bare source ids across every prefix", () => {
    const pats = engineWith([
      ["my-initiative", { adr_prefix: "ADR-PROJ" }],
      ["other-initiative", { adr_prefix: "ADR-OPS" }],
    ]).engine.idPatterns().wikiSource;
    expect(accepts(pats, "my-initiative/CHARTER")).toBe(true);
    expect(accepts(pats, "other-initiative/CHARTER")).toBe(true);
    expect(accepts(pats, "my-initiative/CONTEXT-GLOSSARY")).toBe(true);
    expect(accepts(pats, "other-initiative/PLAN-ROADMAP")).toBe(true);
    expect(accepts(pats, "CHARTER")).toBe(true);
    expect(accepts(pats, "CONTEXT-GLOSSARY")).toBe(true);
    expect(accepts(pats, "ADR-PROJ-0001")).toBe(true);
    expect(accepts(pats, "ADR-OPS-0026")).toBe(true);
    expect(accepts(pats, "RFC-PROJ-0013")).toBe(true);
    expect(accepts(pats, "RFC-0004")).toBe(true);
    expect(accepts(pats, "EVID-OPS-0003")).toBe(true);
    expect(accepts(pats, "EVID-0006")).toBe(true);
  });

  it("rejects unknown slugs, unconfigured prefixes, and nonsense", () => {
    const pats = engineWith([
      ["my-initiative", { adr_prefix: "ADR-PROJ" }],
      ["other-initiative", { adr_prefix: "ADR-OPS" }],
    ]).engine.idPatterns().wikiSource;
    expect(accepts(pats, "unknown-initiative/CHARTER")).toBe(false);
    expect(accepts(pats, "ADR-XYZ-0001")).toBe(false);
    expect(accepts(pats, "totally-bogus")).toBe(false);
  });
});

describe("wikiSource — no initiatives (generic fallback)", () => {
  it("accepts bare/generic ids but not namespaced or infixed ones", () => {
    const pats = engineWith([]).engine.idPatterns().wikiSource;
    expect(accepts(pats, "CHARTER")).toBe(true);
    expect(accepts(pats, "ADR-XX-0001")).toBe(true);
    expect(accepts(pats, "RFC-0004")).toBe(true);
    expect(accepts(pats, "EVID-0006")).toBe(true);
    expect(accepts(pats, "CONTEXT-GLOSSARY")).toBe(true);
    expect(accepts(pats, "my-initiative/CHARTER")).toBe(false);
    expect(accepts(pats, "RFC-PROJ-0013")).toBe(false);
  });
});

describe("re-derivation after an on-disk prefix change", () => {
  // The ADR-KI-0003 debt this closes: the patterns were memoized on first access with
  // no reset hook. On the engine they are dropped whenever a manifest load detects a
  // change (stamp revalidation) or the manifests are invalidated explicitly.
  it("reflects a changed adr_prefix once the manifest is re-read", () => {
    const { srcRoot, engine } = engineWith([["a", { adr_prefix: "ADR-PROJ" }]]);
    const writePrefix = (p: string) =>
      writeFileSync(join(srcRoot, "a", "initiative.json"), JSON.stringify({ adr_prefix: p, tags: [], recommends: [] }));

    expect(anyMatch(engine.idPatterns().anyAdr, "ADR-PROJ-0001")).toBe(true);
    expect(anyMatch(engine.idPatterns().anyAdr, "ADR-OPS-0026")).toBe(false);

    // Change the prefix on disk. The memo still says PROJ until a load notices…
    writePrefix("ADR-OPS");
    expect(anyMatch(engine.idPatterns().anyAdr, "ADR-OPS-0026")).toBe(false);
    // …a manifest load is the detection trigger (stamp revalidation drops the memo).
    expect(engine.manifest("a").config?.adr_prefix).toBe("ADR-OPS");
    expect(anyMatch(engine.idPatterns().anyAdr, "ADR-OPS-0026")).toBe(true);
    expect(anyMatch(engine.idPatterns().anyAdr, "ADR-PROJ-0001")).toBe(false);

    // Explicit invalidation drops it too.
    writePrefix("ADR-NEW");
    engine.invalidateManifests();
    expect(anyMatch(engine.idPatterns().anyAdr, "ADR-NEW-0001")).toBe(true);
  });

  it("two engines over different roots never see each other's prefixes", () => {
    const a = engineWith([["x", { adr_prefix: "ADR-AAA" }]]).engine;
    const b = engineWith([["y", { adr_prefix: "ADR-BBB" }]]).engine;
    expect(anyMatch(a.idPatterns().anyAdr, "ADR-AAA-0001")).toBe(true);
    expect(anyMatch(a.idPatterns().anyAdr, "ADR-BBB-0001")).toBe(false);
    expect(anyMatch(b.idPatterns().anyAdr, "ADR-BBB-0001")).toBe(true);
  });
});

describe("adrPrefixInfix / expectedIdPrefix — the shared mint/validate derivation", () => {
  it("derives the prefix scaffold mints for every (docType, adr_prefix) pair", () => {
    expect(adrPrefixInfix("ADR-ERL")).toBe("ERL");
    expect(adrPrefixInfix("ADR")).toBe("");
    expect(adrPrefixInfix("PROJ")).toBe("PROJ");
    expect(expectedIdPrefix("adr", "ADR-ERL")).toBe("ADR-ERL");
    expect(expectedIdPrefix("rfc", "ADR-ERL")).toBe("RFC-ERL");
    expect(expectedIdPrefix("evidence", "ADR-ERL")).toBe("EVID-ERL");
    expect(expectedIdPrefix("rfc", "ADR")).toBe("RFC");
    expect(expectedIdPrefix("evidence", "ADR")).toBe("EVID");
  });
});
