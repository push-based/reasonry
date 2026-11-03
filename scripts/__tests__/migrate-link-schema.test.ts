// Tests for scripts/migrate-link-schema.mjs — the frontmatter link-schema migrator.
//
// The migrator is driven as a SUBPROCESS (`node scripts/migrate-link-schema.mjs …`)
// rather than imported, for two reasons: it is a plain .mjs with no type
// declarations (importing it would break `tsc --noEmit`), and the CLI surface —
// dry-run-by-default, --execute, --report, exit code — is part of what needs
// covering.
//
// Every test stages its own copy of packages/mcp/src/__fixtures__/migration into a
// fresh temp dir. The fixture corpus itself is NEVER mutated; `stage()` copies
// out and all writes land under os.tmpdir(). Each test gets its own copy, so
// vitest's per-file fork isolation is not relied on for correctness here.
//
// The oracle is packages/mcp/src/__fixtures__/migration/README.md: every expected
// `links` / `succeeded_by` / `resolves` / `refined_by` / `resolved_by` value
// asserted below is transcribed from it, with the fixture case number named in
// the describe block.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, relative } from "node:path";
import matter from "gray-matter";

const REPO_ROOT = resolve(__dirname, "..", "..");
const SCRIPT = join(REPO_ROOT, "scripts", "migrate-link-schema.mjs");
const FIXTURES = join(REPO_ROOT, "scripts", "__fixtures__", "migration");

const tempDirs: string[] = [];

/** Copy the fixture corpus into a fresh temp dir. Returns the staged root. */
function stage(): string {
  const root = mkdtempSync(join(tmpdir(), "migrate-link-schema-"));
  tempDirs.push(root);
  const corpus = join(root, "corpus");
  cpSync(FIXTURES, corpus, { recursive: true });
  return corpus;
}

interface MigrationReport {
  mode: string;
  assumptions: string[];
  totals: Record<string, number>;
  changedFiles: Array<{
    file: string;
    id: string | null;
    before: { frontmatter: string | null };
    after: { frontmatter: string | null };
    afterFields: Record<string, unknown>;
    succeededByProvenance: Array<{ successor: string; sourceFields: string[]; relations: string[] }>;
  }>;
  flattenedDistinctions: Array<{
    id: string | null;
    relationsFlattened: string[];
    contributions: Array<{ successor: string; sourceFields: string[]; relations: string[] }>;
  }>;
  liveDocsWithSuccessor: Array<{ id: string | null; status: string | null; succeeded_by: string[] }>;
  resolvedByConsumed: Array<{ file: string; fromId: string | null; target: string; targetFile: string | null }>;
  needsHumanDecision: Array<{
    file: string;
    fromId: string | null;
    target: string;
    targetDocType: string | null;
    targetStatus: string | null;
    resolution: string;
  }>;
  droppedDependsOn: Array<{ fromId: string | null; droppedTarget: string; file: string }>;
  linksBlockComments: Array<{
    file: string;
    position: string;
    movedAboveLinksKey: boolean;
    rule: string;
    stale: boolean;
    rewritten: boolean;
    needsHumanDecision: boolean;
    original: string;
    proposed: string;
  }>;
  dedupes: Array<{ file: string; id: string }>;
  unsafeFiles: Array<{ file: string; reasons: string[] }>;
  skippedNotADocument: string[];
  nonUniqueIds: Array<{ id: string; keys: string[]; files: string[] }>;
  nonUniqueIdReferences: Array<{ from: string; id: string; resolvedKey: string | null; how: string }>;
  linksBodySections: Array<{ file: string; count: number }>;
  foldTargetsOutsideCorpus: Array<{ sourceId: string | null; subkey: string; targetId: string }>;
}

/** Run the migrator over a staged corpus and return its JSON report.
 *  Exit code 2 ("some document was refused as unsafe") is a documented,
 *  non-fatal outcome for a shell caller, so it is captured rather than thrown. */
function migrate(corpus: string, opts: { execute?: boolean } = {}): MigrationReport & { exitCode: number } {
  const reportBase = join(corpus, "..", "report");
  const args = [SCRIPT, corpus, "--report", reportBase, "--quiet"];
  if (opts.execute) args.push("--execute");
  let exitCode = 0;
  try {
    execFileSync(process.execPath, args, { encoding: "utf8" });
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status !== 2) throw err;
    exitCode = status;
  }
  const report = JSON.parse(readFileSync(`${reportBase}.json`, "utf8")) as MigrationReport;
  return { ...report, exitCode };
}

/** Locate a staged fixture by the ID in its frontmatter. */
function fileForId(corpus: string, id: string, initiative?: string): string {
  for (const abs of walk(corpus)) {
    if (!abs.endsWith(".md")) continue;
    const raw = readFileSync(abs, "utf8");
    if (!raw.startsWith("---")) continue;
    const data = matter(raw).data as Record<string, unknown>;
    if (data.id !== id) continue;
    if (initiative && data.initiative !== initiative) continue;
    return abs;
  }
  throw new Error(`no fixture with id ${id}${initiative ? ` in ${initiative}` : ""}`);
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out.sort();
}

/** Parsed frontmatter of a staged document. */
function fm(corpus: string, id: string, initiative?: string): Record<string, unknown> {
  return matter(readFileSync(fileForId(corpus, id, initiative), "utf8")).data;
}

/** Everything after the closing frontmatter delimiter, byte-for-byte. */
function bodyOf(raw: string): string {
  const lines = raw.split("\n");
  let seen = 0;
  for (let i = 0; i < lines.length; i++) {
    if (/^---[ \t]*$/.test(lines[i])) {
      seen++;
      if (seen === 2) return lines.slice(i).join("\n");
    }
  }
  return raw;
}

// ── Fixture-corpus arithmetic, DERIVED ───────────────────────────────────────
//
// Never hardcode the document count: adding one fixture used to break four
// unrelated assertions that had `27` written into them, and the tree already
// held 28 `.md` files because of the README.

/** Every `.md` in the fixture tree that is actually a document. The README is
 *  a plain markdown file and is deliberately counted separately. */
const FIXTURE_DOC_COUNT = walk(FIXTURES).filter(f => f.endsWith(".md") && !f.endsWith("README.md")).length;

/** The documents this corpus refuses BY DESIGN: both carry an unpaired
 *  `links.resolved_by`, which per D7 refuses the whole document rather than
 *  inventing a forward edge. Named, not counted, so a new refusal is a test
 *  failure rather than an arithmetic adjustment. */
const REFUSED_BY_DESIGN = ["RFC-ALPHA-0007", "RFC-ALPHA-0015"];
const FIXTURE_CHANGED_COUNT = FIXTURE_DOC_COUNT - REFUSED_BY_DESIGN.length;

// One shared migrated corpus for the many read-only value assertions; tests
// that need a pristine or specially-seeded corpus call stage() themselves.
let migrated: string;
let migratedReport: MigrationReport;

beforeAll(() => {
  migrated = stage();
  migratedReport = migrate(migrated, { execute: true });
});

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

describe("CLI contract", () => {
  it("is dry-run by default: writes a report but never touches a document", () => {
    const corpus = stage();
    const before = walk(corpus).map(f => [f, readFileSync(f, "utf8")] as const);

    const report = migrate(corpus);

    expect(report.mode).toBe("dry-run");
    expect(report.totals.filesChanged).toBe(FIXTURE_CHANGED_COUNT);
    for (const [file, content] of before) {
      expect(readFileSync(file, "utf8"), `${relative(corpus, file)} must be untouched by a dry run`).toBe(content);
    }
  });

  it("--execute changes exactly the documents the dry run planned", () => {
    expect(migratedReport.mode).toBe("execute");
    expect(migratedReport.totals.filesChanged).toBe(FIXTURE_CHANGED_COUNT);
    expect(migratedReport.totals.documentsScanned).toBe(FIXTURE_DOC_COUNT);
    expect(migratedReport.totals.filesUnsafe).toBe(REFUSED_BY_DESIGN.length);
  });

  it("skips a file with no frontmatter as 'not a document' rather than flagging it unsafe", () => {
    // The fixture README.md is a plain markdown file. A corpus README must not
    // inflate the unsafe count, or the human gate learns to ignore that number.
    expect(migratedReport.skippedNotADocument).toEqual(["README.md"]);
    // The only refusals are the two by-design D7 ones — nothing structural.
    expect(
      migratedReport.unsafeFiles.map(u => u.file.split("/").pop()!.split("-").slice(0, 3).join("-")).sort(),
    ).toEqual([...REFUSED_BY_DESIGN].sort());
  });

  it("self-test passes", () => {
    const out = execFileSync(process.execPath, [SCRIPT, "--self-test"], { encoding: "utf8" });
    expect(out).toContain("4/4 passed, 0 failed");
  });
});

describe("hazard 1 — the four YAML array shapes", () => {
  it("1a inline flow: ADR-ALPHA-0034", () => {
    expect(fm(migrated, "ADR-ALPHA-0034").links).toEqual(["ADR-ALPHA-0001", "ADR-ALPHA-0059", "ADR-BETA-0005"]);
  });

  it("1b block list, unquoted: glossary and ADR-ALPHA-0046", () => {
    expect(fm(migrated, "CONTEXT-GLOSSARY").links).toEqual(["CHARTER"]);
    // ADR-ALPHA-0046 carries BOTH related and evidence as unquoted block lists.
    expect(fm(migrated, "ADR-ALPHA-0046").links).toEqual([
      "ADR-ALPHA-0028",
      "ADR-ALPHA-0034",
      "ADR-ALPHA-0036",
      "ADR-ALPHA-0045",
      "ADR-ALPHA-0075",
      "ADR-BETA-0074",
      "EVID-ALPHA-0008",
      "EVID-ALPHA-0026",
    ]);
  });

  it("1c multi-line flow with a trailing comma: ADR-ALPHA-0024, ADR-ALPHA-0025, ADR-BETA-0003", () => {
    expect(fm(migrated, "ADR-ALPHA-0024").links).toEqual([
      "ADR-ALPHA-0017",
      "ADR-ALPHA-0018",
      "ADR-ALPHA-0052",
      "ADR-ALPHA-0067",
      "ADR-ALPHA-0075",
      "ADR-BETA-0005",
      "EVID-BETA-0025",
      "RFC-ALPHA-0009",
    ]);
    expect(fm(migrated, "ADR-ALPHA-0025").links).toEqual([
      "ADR-ALPHA-0012",
      "ADR-ALPHA-0017",
      "ADR-ALPHA-0018",
      "ADR-ALPHA-0024",
    ]);
    expect(fm(migrated, "ADR-BETA-0003").links).toEqual([
      "ADR-ALPHA-0001",
      "ADR-ALPHA-0004",
      "ADR-ALPHA-0034",
      "ADR-ALPHA-0036",
      "ADR-BETA-0021",
      "ADR-BETA-0042",
    ]);
  });

  it("1d empty: example-alpha/CHARTER keeps a links anchor rather than losing the key", () => {
    const data = fm(migrated, "CHARTER", "example-alpha");
    expect(data.links).toEqual([]);
    expect(readFileSync(fileForId(migrated, "CHARTER", "example-alpha"), "utf8")).toContain("links: []");
  });

  it("every migrated document parses, and `links` is a flat array of strings everywhere", () => {
    for (const abs of walk(migrated)) {
      if (!abs.endsWith(".md") || abs.endsWith("README.md")) continue;
      const data = matter(readFileSync(abs, "utf8")).data as Record<string, unknown>;
      // A refused document is byte-identical, so it is still in the old shape.
      if (REFUSED_BY_DESIGN.includes(data.id as string)) continue;
      expect(Array.isArray(data.links), `${relative(migrated, abs)} links must be a flat array`).toBe(true);
      for (const entry of data.links as unknown[]) expect(typeof entry).toBe("string");
      expect(data.links, `${relative(migrated, abs)} links must be sorted-unique`).toEqual(
        [...new Set(data.links as string[])].sort(),
      );
    }
  });

  it("no old link sub-key or superseded_by scalar survives anywhere", () => {
    const dead = [
      "related",
      "evidence",
      "depends_on",
      "absorbs",
      "absorbed_by",
      "supersedes",
      "partially_superseded_by",
    ];
    for (const abs of walk(migrated)) {
      if (!abs.endsWith(".md") || abs.endsWith("README.md")) continue;
      const data = matter(readFileSync(abs, "utf8")).data as Record<string, unknown>;
      expect(data.superseded_by, relative(migrated, abs)).toBeUndefined();
      for (const key of dead) expect(data[key], `${relative(migrated, abs)} ${key}`).toBeUndefined();
    }
  });
});

describe("hazard 3 — the supersession merge", () => {
  it("ADR-ALPHA-0047 collects four successors from two relations across two initiatives", () => {
    const data = fm(migrated, "ADR-ALPHA-0047");
    expect(data.links).toEqual(["ADR-ALPHA-0001", "ADR-ALPHA-0034", "ADR-ALPHA-0048", "ADR-BETA-0005"]);
    expect(data.succeeded_by).toEqual(["ADR-ALPHA-0004", "ADR-ALPHA-0034", "ADR-BETA-0003", "ADR-BETA-0005"]);
    // status is untouched by the migration
    expect(data.status).toBe("archived");
  });

  it("reports ADR-ALPHA-0047's flattened distinction with per-successor provenance", () => {
    const entry = migratedReport.flattenedDistinctions.find(f => f.id === "ADR-ALPHA-0047");
    expect(entry).toBeDefined();
    expect(entry!.relationsFlattened).toEqual(["absorption", "reversal"]);

    const byId = Object.fromEntries(entry!.contributions.map(c => [c.successor, c]));
    // ADR-ALPHA-0034 is the REVERSAL (the top-level scalar, confirmed by the
    // successor's own links.supersedes)…
    expect(byId["ADR-ALPHA-0034"].relations).toEqual(["reversal"]);
    expect(byId["ADR-ALPHA-0034"].sourceFields).toContain("superseded_by (top-level scalar)");
    expect(byId["ADR-ALPHA-0034"].sourceFields).toContain("links.supersedes on ADR-ALPHA-0034");
    // …while the other three are ABSORPTIONS.
    for (const id of ["ADR-ALPHA-0004", "ADR-BETA-0003", "ADR-BETA-0005"]) {
      expect(byId[id].relations, id).toEqual(["absorption"]);
      expect(byId[id].sourceFields, id).toContain("links.absorbed_by");
    }
  });

  it("consumes links.supersedes / links.absorbs from the source documents", () => {
    // ADR-ALPHA-0034 forfeits supersedes; ADR-ALPHA-0004 forfeits both supersedes and
    // absorbs. Neither gains a succeeded_by of its own.
    const a34 = fm(migrated, "ADR-ALPHA-0034");
    expect(a34.succeeded_by).toBeUndefined();
    expect(a34.links).toEqual(["ADR-ALPHA-0001", "ADR-ALPHA-0059", "ADR-BETA-0005"]);

    const a4 = fm(migrated, "ADR-ALPHA-0004");
    expect(a4.succeeded_by).toBeUndefined();
    expect(a4.links).toEqual(["ADR-ALPHA-0036"]);
  });

  it("ADR-ALPHA-0051: the no-scalar variant folds absorbed_by alone", () => {
    const data = fm(migrated, "ADR-ALPHA-0051");
    expect(data.links).toEqual(["ADR-ALPHA-0031", "ADR-ALPHA-0048", "ADR-BETA-0021"]);
    expect(data.succeeded_by).toEqual(["ADR-ALPHA-0031", "ADR-ALPHA-0059"]);
  });

  it("already-paired folds dedupe rather than duplicating: ADR-ALPHA-0025 / ADR-ALPHA-0026", () => {
    // Each carries absorbed_by: [ADR-ALPHA-0024] AND is named in ADR-ALPHA-0024's
    // links.absorbs. One entry, not two — and not a flattened distinction,
    // since both fields express the same relation.
    expect(fm(migrated, "ADR-ALPHA-0025").succeeded_by).toEqual(["ADR-ALPHA-0024"]);
    expect(fm(migrated, "ADR-ALPHA-0026").succeeded_by).toEqual(["ADR-ALPHA-0024"]);
    expect(migratedReport.flattenedDistinctions.map(f => f.id)).toEqual(["ADR-ALPHA-0047"]);

    const changed = migratedReport.changedFiles.find(f => f.id === "ADR-ALPHA-0025")!;
    const prov = changed.succeededByProvenance[0];
    expect(prov.sourceFields).toEqual(["links.absorbed_by", "links.absorbs on ADR-ALPHA-0024"]);
    expect(prov.relations).toEqual(["absorption"]);
  });

  it("reports fold targets that live outside the corpus instead of silently dropping them", () => {
    const pairs = migratedReport.foldTargetsOutsideCorpus.map(f => `${f.sourceId}:${f.subkey}->${f.targetId}`);
    expect(pairs.sort()).toEqual([
      "ADR-ALPHA-0004:supersedes->ADR-ALPHA-0048",
      "ADR-ALPHA-0034:supersedes->ADR-BETA-0021",
      "ADR-ALPHA-0043:absorbs->ADR-ALPHA-0057",
    ]);
  });
});

describe("hazard 4 — a live document that gains a successor", () => {
  it("ADR-BETA-0041 stays accepted while carrying succeeded_by", () => {
    const data = fm(migrated, "ADR-BETA-0041");
    expect(data.status).toBe("accepted");
    expect(data.links).toEqual(["ADR-BETA-0022", "ADR-BETA-0032"]);
    expect(data.succeeded_by).toEqual(["ADR-BETA-0075"]);
  });

  it("surfaces every live doc carrying a successor for eyeball review (D4)", () => {
    const ids = migratedReport.liveDocsWithSuccessor.map(d => d.id).sort();
    expect(ids).toEqual(["ADR-BETA-0041", "EVID-ALPHA-0010"]);
  });

  it("the fold works identically on an evidence document: EVID-ALPHA-0010", () => {
    const data = fm(migrated, "EVID-ALPHA-0010");
    expect(data.succeeded_by).toEqual(["EVID-ALPHA-0015"]);
    expect(data.links).toEqual([
      "ADR-ALPHA-0045",
      "ADR-ALPHA-0053",
      "ADR-ALPHA-0064",
      "EVID-ALPHA-0006",
      "EVID-ALPHA-0015",
      "EVID-ALPHA-0022",
      "EVID-ALPHA-0024",
      "RFC-ALPHA-0014",
      "RFC-ALPHA-0015",
    ]);
  });
});

describe("hazard 5 — cross-file and cross-initiative folds", () => {
  it("ADR-BETA-0003 is both a fold source and a fold target, across initiatives", () => {
    const data = fm(migrated, "ADR-BETA-0003");
    // Its own partially_superseded_by becomes succeeded_by…
    expect(data.succeeded_by).toEqual(["ADR-ALPHA-0034", "ADR-ALPHA-0036"]);
    // …while its links.absorbs was consumed into ADR-ALPHA-0047 (a example-alpha file).
    expect(fm(migrated, "ADR-ALPHA-0047").succeeded_by as string[]).toContain("ADR-BETA-0003");
  });

  it("ADR-ALPHA-0013 keeps refined_by loser-side, unchanged and un-inverted (D6)", () => {
    const data = fm(migrated, "ADR-ALPHA-0013");
    expect(data.refined_by).toEqual(["ADR-ALPHA-0063", "ADR-BETA-0072"]); // source order preserved
    expect(data.links).toEqual([
      "ADR-ALPHA-0001",
      "ADR-ALPHA-0039",
      "ADR-ALPHA-0050",
      "ADR-ALPHA-0052",
      "EVID-BETA-0027",
      "RFC-ALPHA-0007",
    ]);
  });

  it("D6 negative space: the cross-initiative refine TARGET receives no new field", () => {
    const data = fm(migrated, "ADR-BETA-0072");
    expect(data.links).toEqual(["EVID-BETA-0027"]);
    expect(data.refines).toBeUndefined();
    expect(data.refined_by).toBeUndefined();
    expect(data.succeeded_by).toBeUndefined();
    // Only the mechanical links flattening — nothing else on this file.
    const before = matter(
      readFileSync(join(FIXTURES, relative(migrated, fileForId(migrated, "ADR-BETA-0072"))), "utf8"),
    ).data as Record<string, unknown>;
    expect(Object.keys(data).sort()).toEqual(Object.keys(before).sort());
  });
});

describe("hazard 6 — resolved_by is split by pairing, never promoted, never inverted (D7)", () => {
  // The disposal in one line: PAIRED → drop the redundant key; UNPAIRED →
  // refuse the whole document. A promoted top-level `resolved_by:` is not a
  // third option: graph.ts has no reader for it, so a promoted key parses,
  // validates clean, and contributes zero edges — data on disk and invisible.

  it("NO document anywhere emits a top-level resolved_by field", () => {
    for (const abs of walk(migrated)) {
      if (!abs.endsWith(".md") || abs.endsWith("README.md")) continue;
      const data = matter(readFileSync(abs, "utf8")).data as Record<string, unknown>;
      if (REFUSED_BY_DESIGN.includes(data.id as string)) continue; // byte-identical, still nested
      expect(data.resolved_by, `${relative(migrated, abs)} must not carry a top-level resolved_by`).toBeUndefined();
    }
  });

  it("UNPAIRED: RFC-ALPHA-0007 is refused whole and left byte-identical", () => {
    const rel = relative(migrated, fileForId(migrated, "RFC-ALPHA-0007"));
    expect(readFileSync(join(migrated, rel), "utf8")).toBe(readFileSync(join(FIXTURES, rel), "utf8"));
    expect(migratedReport.unsafeFiles.find(u => u.file === rel)!.reasons[0]).toContain("no matching forward");
    // Refused means NOT partially migrated: the paired entry survives too.
    expect(fm(migrated, "RFC-ALPHA-0007").links).not.toBeInstanceOf(Array);
    expect(migratedReport.resolvedByConsumed.some(c => c.fromId === "RFC-ALPHA-0007")).toBe(false);
  });

  it("reports each unpaired target's doc_type and status so the known-bad cases are visible", () => {
    const byTarget = Object.fromEntries(
      migratedReport.needsHumanDecision.filter(d => d.fromId === "RFC-ALPHA-0007").map(d => [d.target, d]),
    );
    // ADR-ALPHA-0061 IS paired, so it is not a human-decision row.
    expect(byTarget["ADR-ALPHA-0061"]).toBeUndefined();
    // known-bad #1: inverting would write `resolves` onto a retired document
    expect(byTarget["ADR-ALPHA-0043"]).toMatchObject({ targetDocType: "adr", targetStatus: "superseded" });
    expect(byTarget["ADR-ALPHA-0046"]).toMatchObject({ targetDocType: "adr", targetStatus: "accepted" });
  });

  it("known-bad #2: RFC-ALPHA-0015 is resolved by an EVID, not an ADR — refused, not inverted", () => {
    const rel = relative(migrated, fileForId(migrated, "RFC-ALPHA-0015"));
    expect(readFileSync(join(migrated, rel), "utf8")).toBe(readFileSync(join(FIXTURES, rel), "utf8"));

    const entry = migratedReport.needsHumanDecision.find(d => d.fromId === "RFC-ALPHA-0015")!;
    expect(entry).toMatchObject({ target: "EVID-ALPHA-0010", targetDocType: "evidence", targetStatus: "documented" });

    // The target must NOT have gained a `resolves` field.
    expect(fm(migrated, "EVID-ALPHA-0010").resolves).toBeUndefined();
  });

  it("ADR-ALPHA-0046 gains no resolves field — the pairing really was missing", () => {
    expect(fm(migrated, "ADR-ALPHA-0046").resolves).toBeUndefined();
  });

  it("a genuine forward resolves is promoted as-is: ADR-ALPHA-0061", () => {
    expect(fm(migrated, "ADR-ALPHA-0061").resolves).toEqual(["RFC-ALPHA-0007"]);
  });
});

describe("hazard 7 — related ∩ evidence dedupe", () => {
  it("RFC-ALPHA-0019: EVID-ALPHA-0015 appears once, not twice", () => {
    expect(fm(migrated, "RFC-ALPHA-0019").links).toEqual([
      "ADR-ALPHA-0033",
      "ADR-ALPHA-0045",
      "ADR-ALPHA-0053",
      "ADR-ALPHA-0073",
      "ADR-ALPHA-0083",
      "EVID-ALPHA-0015",
      "EVID-ALPHA-0026",
    ]);
  });

  it("reports every removed duplicate ID rather than deduping silently", () => {
    expect(migratedReport.totals.duplicateIdsRemoved).toBe(1);
    expect(migratedReport.dedupes.map(d => d.id).sort()).toEqual(["EVID-ALPHA-0015"]);
  });
});

describe("hazard 8 — non-unique singleton IDs", () => {
  it("keys the index by initiative/id: two CHARTERs coexist with different content", () => {
    expect(fm(migrated, "CHARTER", "example-alpha").links).toEqual([]);
    expect(fm(migrated, "CHARTER", "example-beta").links).toEqual(["EVID-BETA-0003", "EVID-BETA-0005"]);

    const charter = migratedReport.nonUniqueIds.find(n => n.id === "CHARTER")!;
    expect(charter.keys.sort()).toEqual(["example-alpha/CHARTER", "example-beta/CHARTER"]);
  });

  it("each bare CHARTER reference resolves to its OWN initiative's charter", () => {
    const refs = migratedReport.nonUniqueIdReferences.filter(r => r.id === "CHARTER");
    const byFrom = Object.fromEntries(refs.map(r => [r.from, r]));

    expect(byFrom["example-alpha/context/glossary.md"]).toMatchObject({
      resolvedKey: "example-alpha/CHARTER",
      how: "same-initiative",
    });
    expect(byFrom["example-beta/evidence/EVID-BETA-0003-fixture.md"]).toMatchObject({
      resolvedKey: "example-beta/CHARTER",
      how: "same-initiative",
    });
  });
});

describe("depends_on is dropped, and logged (D1)", () => {
  // No fixture in the corpus carries depends_on (all four real edges live in
  // fds-initiative, which is read-only), so this seeds one.
  it("drops the edge and reports every dropped target", () => {
    const corpus = stage();
    writeFileSync(
      join(corpus, "example-alpha", "decisions", "accepted", "ADR-ALPHA-0099-depends-on-probe.md"),
      [
        "---",
        "doc_type: adr",
        "id: ADR-ALPHA-0099",
        'title: "depends_on probe"',
        "status: accepted",
        'initiative: "example-alpha"',
        "date: 2026-07-26",
        "links:",
        '  related: ["ADR-ALPHA-0001"]',
        '  depends_on: ["ADR-ALPHA-0034", "ADR-ALPHA-0004"]',
        "---",
        "",
        "body",
        "",
      ].join("\n"),
      "utf8",
    );

    const report = migrate(corpus, { execute: true });
    const data = fm(corpus, "ADR-ALPHA-0099");

    expect(data.links).toEqual(["ADR-ALPHA-0001"]);
    expect(data.depends_on).toBeUndefined();

    const dropped = report.droppedDependsOn.filter(d => d.fromId === "ADR-ALPHA-0099");
    expect(dropped.map(d => d.droppedTarget).sort()).toEqual(["ADR-ALPHA-0004", "ADR-ALPHA-0034"]);
    expect(report.totals.droppedDependsOn).toBe(2);
  });
});

// ── Regression tests for the five defects found by adversarial verification ──
//
// Each seeds a minimal document into a staged corpus rather than adding a
// fixture, so the shape under test is visible in one screen next to the
// assertion that pins it.

/** Write a document into the staged corpus and return its absolute path. */
function seed(corpus: string, name: string, lines: string[]): string {
  const abs = join(corpus, "example-alpha", "decisions", "accepted", name);
  writeFileSync(abs, lines.join("\n"), "utf8");
  return abs;
}

describe("DEFECT 1 — resolved_by is disposed of by pairing, never promoted", () => {
  /** An ADR carrying the forward `resolves` edge for `rfcId`. `flat` picks the
   *  already-migrated top-level shape over the legacy sub-key one. */
  function seedResolver(corpus: string, adrId: string, rfcId: string, flat = false): void {
    seed(corpus, `${adrId}-resolver.md`, [
      "---",
      "doc_type: adr",
      `id: ${adrId}`,
      `title: "settles ${rfcId}"`,
      "status: accepted",
      ...(flat ? [`resolves: [${rfcId}]`] : []),
      'initiative: "example-alpha"',
      ...(flat ? ["links: []"] : ["links:", "  related: []", `  resolves: ["${rfcId}"]`]),
      "---",
      "",
      "body",
      "",
    ]);
  }

  it("PAIRED: the redundant key is dropped, the target is untouched, and the pair is logged", () => {
    const corpus = stage();
    seedResolver(corpus, "ADR-ALPHA-0089", "RFC-ALPHA-0090");
    seed(corpus, "RFC-ALPHA-0090-paired.md", [
      "---",
      "doc_type: rfc",
      "id: RFC-ALPHA-0090",
      'title: "paired resolved_by"',
      "status: resolved",
      'initiative: "example-alpha"',
      "links:",
      '  related: ["ADR-ALPHA-0001"]',
      '  resolved_by: ["ADR-ALPHA-0089"]',
      "---",
      "",
      "body",
      "",
    ]);

    const report = migrate(corpus, { execute: true });
    const data = fm(corpus, "RFC-ALPHA-0090");

    // The key is gone, the document migrated normally, and no fourth
    // top-level field appeared.
    expect(data.resolved_by).toBeUndefined();
    expect(data.links).toEqual(["ADR-ALPHA-0001"]);
    expect(report.unsafeFiles.some(u => u.file.includes("RFC-ALPHA-0090"))).toBe(false);

    // Nothing is lost: the forward edge already lived on the target, which
    // gained nothing beyond its own ordinary links flattening.
    expect(fm(corpus, "ADR-ALPHA-0089").resolves).toEqual(["RFC-ALPHA-0090"]);
    expect(fm(corpus, "ADR-ALPHA-0089").resolved_by).toBeUndefined();

    const logged = report.resolvedByConsumed.find(c => c.fromId === "RFC-ALPHA-0090")!;
    expect(logged.target).toBe("ADR-ALPHA-0089");
    expect(logged.file).toContain("RFC-ALPHA-0090");
  });

  it("pairing is established against an ALREADY-MIGRATED target's top-level resolves", () => {
    const corpus = stage();
    seedResolver(corpus, "ADR-ALPHA-0087", "RFC-ALPHA-0086", true);
    seed(corpus, "RFC-ALPHA-0086-paired-flat-target.md", [
      "---",
      "doc_type: rfc",
      "id: RFC-ALPHA-0086",
      'title: "target is already flat"',
      "status: resolved",
      'initiative: "example-alpha"',
      "links:",
      "  related: []",
      '  resolved_by: ["ADR-ALPHA-0087"]',
      "---",
      "",
      "body",
      "",
    ]);

    const report = migrate(corpus, { execute: true });
    expect(fm(corpus, "RFC-ALPHA-0086").resolved_by).toBeUndefined();
    expect(report.resolvedByConsumed.some(c => c.fromId === "RFC-ALPHA-0086")).toBe(true);
    expect(report.unsafeFiles.some(u => u.file.includes("RFC-ALPHA-0086"))).toBe(false);
  });

  it("UNPAIRED: the document is refused byte-identical, counted unsafe, and reported with the target's doc_type and status", () => {
    const corpus = stage();
    const abs = seed(corpus, "RFC-ALPHA-0091-unpaired.md", [
      "---",
      "doc_type: rfc",
      "id: RFC-ALPHA-0091",
      'title: "unpaired resolved_by"',
      "status: resolved",
      'initiative: "example-alpha"',
      "links:",
      '  related: ["ADR-ALPHA-0001"]',
      '  resolved_by: ["ADR-ALPHA-0046"]',
      "---",
      "",
      "body",
      "",
    ]);
    const before = readFileSync(abs, "utf8");

    const report = migrate(corpus, { execute: true });

    expect(readFileSync(abs, "utf8"), "a refused document must be byte-identical").toBe(before);
    expect(report.exitCode).toBe(2);

    const unsafe = report.unsafeFiles.find(u => u.file.includes("RFC-ALPHA-0091"))!;
    expect(unsafe.reasons[0]).toContain("no matching forward");

    const decision = report.needsHumanDecision.find(d => d.fromId === "RFC-ALPHA-0091")!;
    expect(decision).toMatchObject({
      target: "ADR-ALPHA-0046",
      targetDocType: "adr",
      targetStatus: "accepted",
      resolution: "same-initiative",
    });
    // Refusing is not inventing: the target gains nothing.
    expect(fm(corpus, "ADR-ALPHA-0046").resolves).toBeUndefined();
  });

  it("MIXED: one unpaired entry refuses the WHOLE document — no partial migration", () => {
    const corpus = stage();
    seedResolver(corpus, "ADR-ALPHA-0088", "RFC-ALPHA-0092");
    const abs = seed(corpus, "RFC-ALPHA-0092-mixed.md", [
      "---",
      "doc_type: rfc",
      "id: RFC-ALPHA-0092",
      'title: "one paired, one unpaired"',
      "status: resolved",
      'initiative: "example-alpha"',
      "links:",
      '  related: ["ADR-ALPHA-0001"]',
      '  resolved_by: ["ADR-ALPHA-0088", "ADR-ALPHA-0046"]',
      "---",
      "",
      "body",
      "",
    ]);
    const before = readFileSync(abs, "utf8");

    const report = migrate(corpus, { execute: true });

    expect(readFileSync(abs, "utf8"), "a mixed document must not be partially migrated").toBe(before);
    expect(report.unsafeFiles.some(u => u.file.includes("RFC-ALPHA-0092"))).toBe(true);
    // The paired half must NOT be reported as consumed — it was not dropped.
    expect(report.resolvedByConsumed.some(c => c.fromId === "RFC-ALPHA-0092")).toBe(false);
    expect(report.needsHumanDecision.filter(d => d.fromId === "RFC-ALPHA-0092").map(d => d.target)).toEqual([
      "ADR-ALPHA-0046",
    ]);
  });

  it("a target outside the corpus cannot establish pairing, so it refuses rather than guessing", () => {
    const corpus = stage();
    seed(corpus, "RFC-ALPHA-0093-offcorpus.md", [
      "---",
      "doc_type: rfc",
      "id: RFC-ALPHA-0093",
      'title: "resolver not in the corpus"',
      "status: resolved",
      'initiative: "example-alpha"',
      "links:",
      "  related: []",
      '  resolved_by: ["ADR-ALPHA-9999"]',
      "---",
      "",
      "body",
      "",
    ]);

    const report = migrate(corpus, { execute: true });
    const decision = report.needsHumanDecision.find(d => d.fromId === "RFC-ALPHA-0093")!;
    expect(decision).toMatchObject({ target: "ADR-ALPHA-9999", targetDocType: null, resolution: "not-in-corpus" });
  });

  it("strips a top-level resolved_by left behind by an earlier build of this migrator", () => {
    const corpus = stage();
    seedResolver(corpus, "ADR-ALPHA-0085", "RFC-ALPHA-0094");
    seed(corpus, "ADR-ALPHA-0094-already-promoted.md", [
      "---",
      "doc_type: rfc",
      "id: RFC-ALPHA-0094",
      'title: "already-promoted resolved_by"',
      "status: resolved",
      "resolved_by: [ADR-ALPHA-0085]",
      'initiative: "example-alpha"',
      "links: [ADR-ALPHA-0001]",
      "---",
      "",
      "body",
      "",
    ]);

    const report = migrate(corpus, { execute: true });
    const data = fm(corpus, "RFC-ALPHA-0094");

    expect(data.resolved_by).toBeUndefined();
    expect(data.links).toEqual(["ADR-ALPHA-0001"]);
    expect(report.resolvedByConsumed.some(c => c.fromId === "RFC-ALPHA-0094")).toBe(true);
  });
});

describe("DEFECT 2 — a flat links array survives a legacy top-level superseded_by", () => {
  it("carries both IDs through instead of emitting links: []", () => {
    const corpus = stage();
    seed(corpus, "ADR-ALPHA-0095-flat-plus-legacy.md", [
      "---",
      "doc_type: adr",
      "id: ADR-ALPHA-0095",
      'title: "flat links, legacy scalar"',
      "status: superseded",
      'initiative: "example-alpha"',
      'superseded_by: "ADR-ALPHA-0034"',
      "links: [ADR-ALPHA-0001, ADR-ALPHA-0004]",
      "---",
      "",
      "body",
      "",
    ]);

    const report = migrate(corpus, { execute: true });
    const data = fm(corpus, "ADR-ALPHA-0095");

    // Both shapes are schema-legal during the transition window, so this
    // document is legacy AND flat. Keying the merge off `isLegacy` read the
    // (empty) sub-key map and destroyed both IDs.
    expect(data.links).toEqual(["ADR-ALPHA-0001", "ADR-ALPHA-0004"]);
    expect(data.succeeded_by).toEqual(["ADR-ALPHA-0034"]);
    expect(data.superseded_by).toBeUndefined();

    // …and the report must not misreport its own before-value as `{}`.
    const changed = report.changedFiles.find(f => f.id === "ADR-ALPHA-0095")!;
    expect((changed as unknown as { beforeFields: Record<string, unknown> }).beforeFields.links).toEqual([
      "ADR-ALPHA-0001",
      "ADR-ALPHA-0004",
    ]);
  });
});

describe("DEFECT 6 — a fold into a refused document refuses the source too", () => {
  // `supersedes`/`absorbs` are CONSUMED from the source and re-emitted as
  // `succeeded_by` on the target. If the target is refused it keeps its legacy
  // frontmatter and never gains that key, so migrating the source alone deletes
  // the edge with no report signal at all.
  function refusedTargetCorpus(): string {
    const corpus = stage();
    // Refused: an unpaired resolved_by naming a target that is not in the corpus.
    seed(corpus, "RFC-ALPHA-0091-refused.md", [
      "---",
      "doc_type: rfc",
      "id: RFC-ALPHA-0091",
      'title: "refused"',
      "status: open",
      'initiative: "example-alpha"',
      "links:",
      '  resolved_by: ["ADR-GHOST-9999"]',
      "---",
      "",
      "body",
      "",
    ]);
    // Folds into the refused document.
    seed(corpus, "ADR-ALPHA-0092-folds-in.md", [
      "---",
      "doc_type: adr",
      "id: ADR-ALPHA-0092",
      'title: "folds in"',
      "status: accepted",
      'initiative: "example-alpha"',
      "links:",
      '  supersedes: ["RFC-ALPHA-0091"]',
      '  related: ["ADR-ALPHA-0001"]',
      "---",
      "",
      "body",
      "",
    ]);
    return corpus;
  }

  it("refuses the folding source, leaving both files byte-identical", () => {
    const corpus = refusedTargetCorpus();
    const path = fileForId(corpus, "ADR-ALPHA-0092");
    const before = readFileSync(path, "utf8");

    const report = migrate(corpus, { execute: true });

    expect(readFileSync(path, "utf8")).toBe(before);
    const ids = report.unsafeFiles
      .map((f: { file: string }) => f.file)
      .sort()
      .join(" ");
    expect(ids).toContain("ADR-ALPHA-0092");
    expect(ids).toContain("RFC-ALPHA-0091");
  });

  it("names the fold key in the refusal reason, so the gate says why", () => {
    const corpus = refusedTargetCorpus();
    const report = migrate(corpus, { execute: false });
    const victim = report.unsafeFiles.find((f: { file: string }) => f.file.includes("ADR-ALPHA-0092"))!;
    expect(JSON.stringify(victim.reasons)).toContain("links.supersedes: RFC-ALPHA-0091");
  });

  it("does not refuse bystanders that merely link to the refused document", () => {
    const corpus = refusedTargetCorpus();
    seed(corpus, "ADR-ALPHA-0093-bystander.md", [
      "---",
      "doc_type: adr",
      "id: ADR-ALPHA-0093",
      'title: "bystander"',
      "status: accepted",
      'initiative: "example-alpha"',
      "links:",
      '  related: ["RFC-ALPHA-0091"]',
      "---",
      "",
      "body",
      "",
    ]);
    const report = migrate(corpus, { execute: true });
    expect(report.unsafeFiles.map((f: { file: string }) => f.file).join(" ")).not.toContain("ADR-ALPHA-0093");
    expect(fm(corpus, "ADR-ALPHA-0093").links).toEqual(["RFC-ALPHA-0091"]);
  });

  it("cascades: a document folding into a document that was itself cascaded is also refused", () => {
    const corpus = refusedTargetCorpus();
    seed(corpus, "ADR-ALPHA-0094-second-order.md", [
      "---",
      "doc_type: adr",
      "id: ADR-ALPHA-0094",
      'title: "second order"',
      "status: accepted",
      'initiative: "example-alpha"',
      "links:",
      '  absorbs: ["ADR-ALPHA-0092"]',
      "---",
      "",
      "body",
      "",
    ]);
    const report = migrate(corpus, { execute: true });
    // 0092 is refused for folding into 0091; 0094 folds into 0092, so it goes too.
    expect(report.unsafeFiles.map((f: { file: string }) => f.file).join(" ")).toContain("ADR-ALPHA-0094");
  });
});

describe("DEFECT 7 — movedAboveLinksKey states what happened, not what would have", () => {
  it("reports false for a document the migrator did not rewrite", () => {
    const corpus = stage();
    seed(corpus, "ADR-ALPHA-0096-noop-with-comment.md", [
      "---",
      "doc_type: adr",
      "id: ADR-ALPHA-0096",
      'title: "already flat"',
      "status: accepted",
      'initiative: "example-alpha"',
      "links: [] # a comment on an already-migrated links line",
      "---",
      "",
      "body",
      "",
    ]);

    const report = migrate(corpus, { execute: true });
    const entry = report.linksBlockComments.find((c: { file: string }) => c.file.includes("ADR-ALPHA-0096"));
    expect(entry).toBeDefined();
    // The document is a no-op — the splice never ran, so nothing moved.
    expect(entry!.movedAboveLinksKey).toBe(false);
  });
});

describe("DEFECT 3 — `links:` is emitted unconditionally, exactly as the report claims", () => {
  it("a document with superseded_by and no links: key still gains one", () => {
    const corpus = stage();
    seed(corpus, "ADR-ALPHA-0096-no-links-key.md", [
      "---",
      "doc_type: adr",
      "id: ADR-ALPHA-0096",
      'title: "no links key at all"',
      "status: superseded",
      'initiative: "example-alpha"',
      'superseded_by: "ADR-ALPHA-0034"',
      "---",
      "",
      "body",
      "",
    ]);

    migrate(corpus, { execute: true });
    const raw = readFileSync(fileForId(corpus, "ADR-ALPHA-0096"), "utf8");

    expect(raw).toContain("links: []");
    expect(fm(corpus, "ADR-ALPHA-0096").links).toEqual([]);
    expect(fm(corpus, "ADR-ALPHA-0096").succeeded_by).toEqual(["ADR-ALPHA-0034"]);
  });

  it("and so does a document with no link data of any kind", () => {
    const corpus = stage();
    seed(corpus, "ADR-ALPHA-0100-bare.md", [
      "---",
      "doc_type: adr",
      "id: ADR-ALPHA-0100",
      'title: "no link data at all"',
      "status: accepted",
      'initiative: "example-alpha"',
      "---",
      "",
      "body",
      "",
    ]);

    migrate(corpus, { execute: true });
    expect(fm(corpus, "ADR-ALPHA-0100").links).toEqual([]);
    // …and it stays put on a second run.
    const second = migrate(corpus, { execute: true });
    expect(second.totals.filesChanged).toBe(0);
  });
});

describe("DEFECT 4 — every comment in or around a links: block is reported", () => {
  const doc = [
    "---",
    "doc_type: adr",
    "id: ADR-ALPHA-0101",
    'title: "comment sites"',
    "status: accepted",
    'initiative: "example-alpha"',
    "# COMMENT-A: column-0, immediately before links:",
    "links:",
    "  # COMMENT-B: whole-line, inside the block",
    '  related: ["ADR-ALPHA-0001"] # COMMENT-C: inline trailing comment',
    "  evidence: []",
    "# COMMENT-D: column-0, immediately after the block",
    "date: 2026-07-26",
    "---",
    "",
    "body",
    "",
  ];

  it("the inline trailing comment survives the splice and is counted", () => {
    const corpus = stage();
    seed(corpus, "ADR-ALPHA-0101-comment-sites.md", doc);

    const report = migrate(corpus, { execute: true });
    const raw = readFileSync(fileForId(corpus, "ADR-ALPHA-0101"), "utf8");

    // It used to be deleted by --execute and omitted from commentsFound,
    // surviving only as a raw echo in changedFiles[].before.frontmatter.
    expect(raw).toContain("# COMMENT-C: inline trailing comment");
    expect(fm(corpus, "ADR-ALPHA-0101").links).toEqual(["ADR-ALPHA-0001"]);

    const mine = report.linksBlockComments.filter(c => c.file.includes("ADR-ALPHA-0101"));
    expect(mine.map(c => c.original.slice(0, 11)).sort()).toEqual([
      "# COMMENT-A",
      "# COMMENT-B",
      "# COMMENT-C",
      "# COMMENT-D",
    ]);
    const byLabel = Object.fromEntries(mine.map(c => [c.original.slice(2, 11), c]));
    expect(byLabel["COMMENT-C"].position).toBe("inline-in-links-block");
  });

  it("a `#` inside a quoted ID is not a comment", () => {
    const corpus = stage();
    seed(corpus, "ADR-ALPHA-0102-hash-in-value.md", [
      "---",
      "doc_type: adr",
      "id: ADR-ALPHA-0102",
      'title: "hash inside a quoted scalar"',
      "status: accepted",
      'initiative: "example-alpha"',
      "links:",
      '  related: ["ADR-ALPHA-0001#anchor"]',
      "---",
      "",
      "body",
      "",
    ]);

    const report = migrate(corpus, { execute: true });
    expect(report.linksBlockComments.filter(c => c.file.includes("ADR-ALPHA-0102"))).toEqual([]);
    expect(fm(corpus, "ADR-ALPHA-0102").links).toEqual(["ADR-ALPHA-0001#anchor"]);
  });

  it("comments the splice does not own are left in place and reported as such", () => {
    const corpus = stage();
    seed(
      corpus,
      "ADR-ALPHA-0103-ambiguous-owner.md",
      doc.map(l => l.replace("ADR-ALPHA-0101", "ADR-ALPHA-0103")),
    );

    const report = migrate(corpus, { execute: true });
    const byLabel = Object.fromEntries(
      report.linksBlockComments.filter(c => c.file.includes("ADR-ALPHA-0103")).map(c => [c.original.slice(2, 11), c]),
    );

    // A / B / C are consumed and re-emitted above the new `links:` line…
    for (const label of ["COMMENT-A", "COMMENT-B", "COMMENT-C"]) {
      expect(byLabel[label].movedAboveLinksKey, label).toBe(true);
    }
    // …while D sits between the block and the next key, where ownership is
    // ambiguous, so it is neither moved nor rewritten.
    expect(byLabel["COMMENT-D"].movedAboveLinksKey).toBe(false);
    expect(byLabel["COMMENT-D"].proposed).toBe(byLabel["COMMENT-D"].original);

    const raw = readFileSync(fileForId(corpus, "ADR-ALPHA-0103"), "utf8");
    const lines = raw.split("\n");
    expect(lines[lines.indexOf("# COMMENT-D: column-0, immediately after the block") + 1]).toBe("date: 2026-07-26");
  });
});

describe("idempotency", () => {
  it("a second --execute run changes nothing and produces a byte-identical corpus", () => {
    const corpus = stage();
    migrate(corpus, { execute: true });
    const afterFirst = walk(corpus)
      .filter(f => f.endsWith(".md"))
      .map(f => [relative(corpus, f), readFileSync(f, "utf8")] as const);

    const second = migrate(corpus, { execute: true });

    expect(second.totals.filesChanged).toBe(0);
    expect(second.totals.filesAlreadyMigrated).toBe(FIXTURE_CHANGED_COUNT);
    expect(second.changedFiles).toEqual([]);
    for (const [rel, content] of afterFirst) {
      expect(readFileSync(join(corpus, rel), "utf8"), `${rel} changed on the second run`).toBe(content);
    }
  });

  it("a second run still reports the surviving succeeded_by and the same refusals", () => {
    const corpus = stage();
    migrate(corpus, { execute: true });
    const second = migrate(corpus, { execute: true });

    // The values must be PRESERVED, not recomputed to empty now that the
    // forward supersedes/absorbs edges are gone.
    expect(second.totals.succeededByEdges).toBe(migratedReport.totals.succeededByEdges);
    // A refused document is byte-identical, so it is refused again, for the
    // same reason, with the same human-decision rows.
    expect(second.totals.filesUnsafe).toBe(REFUSED_BY_DESIGN.length);
    expect(second.needsHumanDecision.map(d => `${d.fromId}->${d.target}`).sort()).toEqual(
      migratedReport.needsHumanDecision.map(d => `${d.fromId}->${d.target}`).sort(),
    );
  });
});

describe("non-destructive to bodies", () => {
  it("no body byte changes anywhere in the corpus", () => {
    for (const abs of walk(migrated)) {
      if (!abs.endsWith(".md")) continue;
      const rel = relative(migrated, abs);
      const before = readFileSync(join(FIXTURES, rel), "utf8");
      expect(bodyOf(readFileSync(abs, "utf8")), `${rel} body must be byte-identical`).toBe(bodyOf(before));
    }
  });

  it("keeps every non-link frontmatter line byte-for-byte, including provenance blocks", () => {
    const raw = readFileSync(fileForId(migrated, "ADR-ALPHA-0047"), "utf8");
    expect(raw).toContain('  reason: "Synthetic provenance reason."');
    expect(raw).toContain("  original_initiative: example-origin");
    expect(raw).toContain('title: "Fixture ADR-ALPHA-0047"');
    expect(raw).toContain('tags: ["topic/example"]');
  });

  it('reports "## Links" body sections without removing them', () => {
    const corpus = stage();
    const target = fileForId(corpus, "ADR-ALPHA-0034");
    const raw = readFileSync(target, "utf8");
    writeFileSync(target, `${raw}\n## Links\n\n- ADR-ALPHA-0001\n`, "utf8");

    const report = migrate(corpus, { execute: true });

    expect(report.linksBodySections).toEqual([{ file: relative(corpus, target), count: 1 }]);
    expect(readFileSync(target, "utf8")).toContain("## Links");
  });
});

describe("the review report is a sufficient human gate", () => {
  it("carries before/after frontmatter for every changed document", () => {
    expect(migratedReport.changedFiles).toHaveLength(FIXTURE_CHANGED_COUNT);
    for (const f of migratedReport.changedFiles) {
      expect(f.before.frontmatter, f.file).toBeTruthy();
      expect(f.after.frontmatter, f.file).toBeTruthy();
      expect(f.after.frontmatter, f.file).not.toBe(f.before.frontmatter);
      expect(f.after.frontmatter, f.file).toContain("links: [");
    }
  });

  it("writes a readable markdown summary alongside the JSON", () => {
    const corpus = stage();
    migrate(corpus, { execute: false });
    const md = readFileSync(join(corpus, "..", "report.md"), "utf8");

    expect(md).toContain("# Link schema migration — review report");
    expect(md).toContain("succeeded_by merges that flattened a distinction (D4)");
    expect(md).toContain("Relations flattened together: **absorption + reversal**");
    expect(md).toContain("resolved_by entries NEEDING A HUMAN DECISION");
    expect(md).toContain("resolved_by keys dropped as redundant");
    expect(md).toContain("Comments found in/attached to a links: block");
    expect(md).toContain("Non-unique document IDs across initiatives");
    expect(md).toContain("Per-document before / after frontmatter");
  });

  it("states the spec-gap assumptions it encodes, and they match what the code does", () => {
    const corpus = stage();
    const report = migrate(corpus);
    const joined = report.assumptions.join(" ");
    expect(joined).toContain("OMITTED");
    expect(joined).toContain("resolved_by");
    expect(joined).toContain("refined_by");
    // DEFECT 1 — the assumption must not still claim a fourth top-level field.
    expect(joined).toContain("THREE top-level link fields");
    expect(joined).toContain("emitted NOWHERE");
    // DEFECT 3 — the `links:` claim is unconditional, and so is the code.
    expect(joined).toContain("`links:` is always emitted");
  });
});

describe("safety on malformed input", () => {
  it("refuses a document with an unknown links sub-key instead of guessing", () => {
    const corpus = stage();
    writeFileSync(
      join(corpus, "example-alpha", "decisions", "accepted", "ADR-ALPHA-0098-stray-key.md"),
      [
        "---",
        "doc_type: adr",
        "id: ADR-ALPHA-0098",
        'title: "stray sub-key"',
        "status: accepted",
        'initiative: "example-alpha"',
        "links:",
        '  related: ["ADR-ALPHA-0001"]',
        '  invented_by: ["ADR-ALPHA-0002"]',
        "---",
        "",
        "body",
        "",
      ].join("\n"),
      "utf8",
    );

    const before = readFileSync(join(corpus, "example-alpha/decisions/accepted/ADR-ALPHA-0098-stray-key.md"), "utf8");
    const report = migrate(corpus, { execute: true });

    const unsafe = report.unsafeFiles.find(u => u.file.includes("ADR-ALPHA-0098"));
    expect(unsafe).toBeDefined();
    expect(unsafe!.reasons[0]).toContain("unknown sub-key");
    // A refusal is visible to a shell caller.
    expect(report.exitCode).toBe(2);
    // Refused means untouched — not partially rewritten.
    expect(readFileSync(join(corpus, "example-alpha/decisions/accepted/ADR-ALPHA-0098-stray-key.md"), "utf8")).toBe(
      before,
    );
    // …and the rest of the corpus still migrated.
    expect(report.totals.filesChanged).toBe(FIXTURE_CHANGED_COUNT);
  });

  it("refuses a document whose frontmatter has no closing delimiter", () => {
    const corpus = stage();
    writeFileSync(
      join(corpus, "example-alpha", "decisions", "accepted", "ADR-ALPHA-0097-unterminated.md"),
      [
        "---",
        "doc_type: adr",
        "id: ADR-ALPHA-0097",
        "status: accepted",
        "links:",
        '  related: ["ADR-ALPHA-0001"]',
        "",
      ].join("\n"),
      "utf8",
    );

    const report = migrate(corpus, { execute: true });
    const unsafe = report.unsafeFiles.find(u => u.file.includes("ADR-ALPHA-0097"));
    expect(unsafe?.reasons[0]).toContain("no closing");
    expect(report.exitCode).toBe(2);
  });
});
