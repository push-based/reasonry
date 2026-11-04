import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TempWorkspace } from "@docs-mcp/test-utils";
import { parseFrontmatter } from "../../../kernel/md/frontmatter.js";
import { validateSourceFrontmatter } from "../source-schema.js";
import { validateReportFrontmatter } from "../report-schema.js";
import { validateWikiFrontmatter } from "../wiki-schema.js";

// One workspace for the whole file. Source/status checks read the singleton config
// (default validStatuses) and the per-initiative manifest via loadInitiativeConfig;
// the wiki source-ID patterns are built lazily from the on-disk initiatives and
// cached at MODULE level in schema.ts (not cleared by ws.reset()), so the first
// access must happen while a deterministic initiative ("my-initiative" / ADR-PROJ)
// is on disk. A single per-file workspace guarantees that.
let ws: TempWorkspace;

beforeAll(() => {
  ws = new TempWorkspace();
  ws.addInitiative("my-initiative", {
    prefix: "PROJ",
    tags: ["topic/x", "kind/decision"],
    recommends: ["summary"],
  });
});

afterAll(() => {
  ws?.cleanup();
});

// ── Builders ─────────────────────────────────────────────────────────────────

const SOURCE_FULL: Record<string, unknown> = {
  doc_type: "adr",
  id: "ADR-PROJ-0001",
  title: "A decision",
  summary: "s",
  status: "accepted",
  initiative: "my-initiative",
  date: "2026-01-01",
  tags: ["topic/x"],
  owners: ["o"],
  reviewers: ["r"],
  links: [],
};

function adr(over: Record<string, unknown> = {}, omit: string[] = []): Record<string, unknown> {
  const base: Record<string, unknown> = { ...SOURCE_FULL };
  for (const k of omit) delete base[k];
  return { ...base, ...over };
}

const REPORT_FULL: Record<string, unknown> = {
  doc_type: "report",
  id: "RPT-0001",
  title: "A report",
  report_type: "drift",
  status: "open",
  date: "2026-01-01",
  reporter: "me",
  initiative: "my-initiative",
  related_sources: ["ADR-PROJ-0001"],
};

function rpt(over: Record<string, unknown> = {}, omit: string[] = []): Record<string, unknown> {
  const base: Record<string, unknown> = { ...REPORT_FULL };
  for (const k of omit) delete base[k];
  return { ...base, ...over };
}

const WIKI_FULL: Record<string, unknown> = {
  title: "Page",
  summary: "s",
  initiative: "my-initiative",
  category: "guide",
  intent: "execute",
  sources: ["ADR-PROJ-0001"],
  last_updated: "2026-01-01",
  last_operation: "generate",
};

function wiki(over: Record<string, unknown> = {}, omit: string[] = []): Record<string, unknown> {
  const base: Record<string, unknown> = { ...WIKI_FULL };
  for (const k of omit) delete base[k];
  return { ...base, ...over };
}

// ── validateSourceFrontmatter ────────────────────────────────────────────────

describe("validateSourceFrontmatter", () => {
  it("accepts a fully-populated, valid ADR with no errors or warnings", () => {
    const r = validateSourceFrontmatter(ws.engine, adr(), "f.md");
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  // The schema is `.passthrough()`, so an undeclared key parses silently. That silence
  // is how the retired `superseded_by` scalar survived an entire migration as dead
  // metadata. Retired keys error; anything else merely unrecognised warns.
  describe("non-conventional and retired fields", () => {
    it.each([
      ["superseded_by", "ADR-PROJ-0002", "succeeded_by (array)"],
      ["supersedes", ["ADR-PROJ-0002"], "succeeded_by"],
      ["partially_superseded_by", ["ADR-PROJ-0002"], "succeeded_by"],
      ["absorbs", ["ADR-PROJ-0002"], "succeeded_by"],
      ["absorbed_by", ["ADR-PROJ-0002"], "succeeded_by"],
      ["resolved_by", ["ADR-PROJ-0002"], "resolves"],
      ["related", ["ADR-PROJ-0002"], "links"],
      ["evidence", ["EVID-PROJ-0001"], "links"],
      ["depends_on", ["ADR-PROJ-0002"], "links"],
    ])("errors on the retired field %s and names its replacement", (field, value, replacement) => {
      const r = validateSourceFrontmatter(ws.engine, { ...adr(), [field]: value }, "f.md");
      expect(r.errors).toHaveLength(1);
      expect(r.errors[0]).toContain(`Retired field "${field}"`);
      expect(r.errors[0]).toContain(replacement);
    });

    it("warns — does not error — on a field it simply does not recognise", () => {
      const r = validateSourceFrontmatter(ws.engine, { ...adr(), custom_field: "x" }, "f.md");
      expect(r.errors).toEqual([]);
      expect(r.warnings).toEqual(['Non-conventional field "custom_field" (not in the document schema)']);
    });

    it("stays silent on every field the schema actually declares", () => {
      const r = validateSourceFrontmatter(
        ws.engine,
        {
          ...adr(),
          succeeded_by: ["ADR-PROJ-0002"],
          resolves: ["RFC-PROJ-0001"],
          refined_by: ["ADR-PROJ-0003"],
          aliases: ["alt name"],
        },
        "f.md",
      );
      expect(r.errors).toEqual([]);
      expect(r.warnings).toEqual([]);
    });
  });

  it("reports every missing required field and returns early (no warnings) when doc_type is absent", () => {
    const r = validateSourceFrontmatter(ws.engine, {}, "f.md");
    for (const f of ["doc_type", "id", "title", "status", "initiative", "date"]) {
      expect(r.errors).toContain(`Missing required field: ${f}`);
    }
    // doc_type missing => early return before any warning computation
    expect(r.warnings).toEqual([]);
  });

  it("flags a malformed date with the format message", () => {
    const r = validateSourceFrontmatter(ws.engine, adr({ date: "06/12/2026" }), "f.md");
    // A present-but-malformed required field gets its format-specific message;
    // "Missing required field" is reserved for genuinely absent fields.
    expect(r.errors).toContain("Invalid date format (expected YYYY-MM-DD)");
    expect(r.errors).not.toContain("Missing required field: date");
  });

  it("rejects an invalid status", () => {
    const r = validateSourceFrontmatter(ws.engine, adr({ status: "bogus" }), "f.md");
    expect(r.errors.some(e => e.startsWith('Invalid status "bogus" (expected: '))).toBe(true);
  });

  it("requires succeeded_by when status is superseded", () => {
    const missing = validateSourceFrontmatter(ws.engine, adr({ status: "superseded" }), "f.md");
    expect(missing.errors).toContain(
      'Status is "superseded" but succeeded_by is missing; name the successor, or add a "> ⚠️ **Superseded** on DATE: reason" banner',
    );

    const present = validateSourceFrontmatter(
      ws.engine,
      adr({ status: "superseded", succeeded_by: ["ADR-PROJ-0002"] }),
      "f.md",
    );
    expect(present.errors).not.toContain(
      'Status is "superseded" but succeeded_by is missing; name the successor, or add a "> ⚠️ **Superseded** on DATE: reason" banner',
    );
  });

  // succeeded_by is the sole supersession field; a non-empty one satisfies the rule.
  it("accepts a non-empty succeeded_by on a superseded doc", () => {
    const r = validateSourceFrontmatter(
      ws.engine,
      adr({ status: "superseded", succeeded_by: ["ADR-PROJ-0002"] }),
      "f.md",
    );
    expect(r.errors).toEqual([]);
  });

  it("accepts multiple successors in succeeded_by", () => {
    const r = validateSourceFrontmatter(
      ws.engine,
      adr({ status: "superseded", succeeded_by: ["ADR-PROJ-0002", "ADR-PROJ-0003"] }),
      "f.md",
    );
    expect(r.errors).toEqual([]);
  });

  it("does not let an empty succeeded_by satisfy the superseded rule", () => {
    // An empty array names no successor; treating it as satisfaction would make
    // the rule trivially bypassable by the scaffold's own default.
    const r = validateSourceFrontmatter(ws.engine, adr({ status: "superseded", succeeded_by: [] }), "f.md");
    expect(r.errors).toContain(
      'Status is "superseded" but succeeded_by is missing; name the successor, or add a "> ⚠️ **Superseded** on DATE: reason" banner',
    );
  });

  it("allows an accepted doc to carry succeeded_by (the partial-supersession encoding)", () => {
    const r = validateSourceFrontmatter(
      ws.engine,
      adr({ status: "accepted", succeeded_by: ["ADR-PROJ-0002"] }),
      "f.md",
    );
    expect(r.errors).toEqual([]);
  });

  it("rejects a non-array succeeded_by", () => {
    const r = validateSourceFrontmatter(ws.engine, adr({ succeeded_by: "ADR-PROJ-0002" }), "f.md");
    expect(r.errors.some(e => e.startsWith("succeeded_by:"))).toBe(true);
  });

  // ── links shape ───────────────────────────────────────────────────────────
  // The flat array is the ONLY accepted shape. The typed map is a schema error.

  it("rejects the retired typed links map", () => {
    const r = validateSourceFrontmatter(
      ws.engine,
      adr({ links: { related: ["ADR-PROJ-0002"], evidence: ["EVID-PROJ-0001"] } }),
      "f.md",
    );
    expect(r.errors.some(e => e.startsWith("links"))).toBe(true);
  });

  it("rejects a map-shaped links block parsed from real YAML frontmatter", () => {
    // End-to-end: parse → validate, so the parser cannot quietly normalize the
    // map into something acceptable. This is the migration's terminal contract.
    const fm = parseFrontmatter(
      [
        "---",
        'doc_type: "adr"',
        'id: "ADR-PROJ-0001"',
        'title: "Map shape"',
        'summary: "s"',
        'status: "accepted"',
        'initiative: "my-initiative"',
        'date: "2026-01-01"',
        'tags: ["topic/x"]',
        'owners: ["o"]',
        'reviewers: ["r"]',
        "links:",
        '  related: ["ADR-PROJ-0002"]',
        '  evidence: ["EVID-PROJ-0001"]',
        "---",
        "Body",
      ].join("\n"),
    );
    expect(fm).not.toBeNull();
    // The parser leaves the map intact — it does not flatten it.
    expect(Array.isArray(fm!.links)).toBe(false);
    const r = validateSourceFrontmatter(ws.engine, fm as unknown as Record<string, unknown>, "f.md");
    expect(r.errors.some(e => e.startsWith("links"))).toBe(true);
  });

  it("rejects an empty typed links map", () => {
    // `links: {}` used to be tolerated as "present but empty". It is now a
    // shape error like any other map.
    const r = validateSourceFrontmatter(ws.engine, adr({ links: {} }), "f.md");
    expect(r.errors.some(e => e.startsWith("links"))).toBe(true);
  });

  it("accepts a flat, untyped links array", () => {
    const r = validateSourceFrontmatter(ws.engine, adr({ links: ["ADR-PROJ-0002", "EVID-PROJ-0001"] }), "f.md");
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it("does not warn about a missing links block for an empty flat array", () => {
    // `links: []` is what the scaffold templates emit. It is present-but-empty,
    // not absent.
    const r = validateSourceFrontmatter(ws.engine, adr({ links: [] }), "f.md");
    expect(r.warnings).not.toContain("Missing links block");
    expect(r.errors).toEqual([]);
  });

  it("accepts the new top-level resolves and refined_by arrays", () => {
    const r = validateSourceFrontmatter(
      ws.engine,
      adr({ resolves: ["RFC-PROJ-0001"], refined_by: ["ADR-PROJ-0009"] }),
      "f.md",
    );
    expect(r.errors).toEqual([]);
  });

  it("rejects non-array resolves / refined_by", () => {
    const resolves = validateSourceFrontmatter(ws.engine, adr({ resolves: "RFC-PROJ-0001" }), "f.md");
    expect(resolves.errors.some(e => e.startsWith("resolves:"))).toBe(true);

    const refined = validateSourceFrontmatter(ws.engine, adr({ refined_by: "ADR-PROJ-0009" }), "f.md");
    expect(refined.errors.some(e => e.startsWith("refined_by:"))).toBe(true);
  });

  // ── Coercion hazard ───────────────────────────────────────────────────────
  // The parser hands non-scalar link entries through untouched (it used to
  // String()-coerce them into "[object Object]", which surfaced as a bogus
  // "unknown ID" xref error much later). The schema is what must reject them.

  it("rejects an object entry inside a flat links array", () => {
    const r = validateSourceFrontmatter(ws.engine, adr({ links: ["ADR-PROJ-0002", { id: "ADR-PROJ-0003" }] }), "f.md");
    expect(r.errors.some(e => e.startsWith("links"))).toBe(true);
    // and specifically not the downstream symptom
    expect(r.errors.join("\n")).not.toContain("[object Object]");
  });

  it("rejects a links block that is not a flat array", () => {
    const scalar = validateSourceFrontmatter(ws.engine, adr({ links: "ADR-PROJ-0002" }), "f.md");
    expect(scalar.errors.some(e => e.startsWith("links"))).toBe(true);

    const nested = validateSourceFrontmatter(ws.engine, adr({ links: { related: "ADR-PROJ-0002" } }), "f.md");
    expect(nested.errors.some(e => e.startsWith("links"))).toBe(true);

    // A map whose values ARE arrays of strings — the exact retired shape — is
    // rejected too, and never reported as an "[object Object]" symptom.
    const map = validateSourceFrontmatter(ws.engine, adr({ links: { related: [{ id: "ADR-PROJ-0003" }] } }), "f.md");
    expect(map.errors.some(e => e.startsWith("links"))).toBe(true);
    expect(map.errors.join("\n")).not.toContain("[object Object]");
  });

  it("warns when the tags block is missing for a tag-required type", () => {
    const r = validateSourceFrontmatter(ws.engine, adr({}, ["tags"]), "f.md");
    expect(r.warnings).toContain("Missing tags block (recommended for adr)");
  });

  it("warns when the links block is missing", () => {
    const r = validateSourceFrontmatter(ws.engine, adr({}, ["links"]), "f.md");
    expect(r.warnings).toContain("Missing links block");
  });

  it("warns about missing owners/reviewers for a non-draft doc, but not for a draft", () => {
    const nonDraft = validateSourceFrontmatter(ws.engine, adr({ status: "accepted" }, ["owners", "reviewers"]), "f.md");
    expect(nonDraft.warnings).toContain("No owners specified (non-draft document)");
    expect(nonDraft.warnings).toContain("No reviewers specified (non-draft document)");

    const draft = validateSourceFrontmatter(ws.engine, adr({ status: "draft" }, ["owners", "reviewers"]), "f.md");
    expect(draft.warnings).not.toContain("No owners specified (non-draft document)");
    expect(draft.warnings).not.toContain("No reviewers specified (non-draft document)");
  });

  it("warns about a field the initiative recommends (summary) when it is omitted", () => {
    const r = validateSourceFrontmatter(ws.engine, adr({}, ["summary"]), "f.md");
    expect(r.warnings).toContain("Missing summary (recommended for my-initiative)");
  });

  it("warns about a non-standard initiative when validInitiatives is provided", () => {
    const r = validateSourceFrontmatter(ws.engine, adr({ initiative: "other" }), "f.md", {
      validInitiatives: ["my-initiative"],
    });
    expect(r.warnings.some(w => w.startsWith('Non-standard initiative: "other" (expected: my-initiative)'))).toBe(true);
  });

  it("delegates to report validation when doc_type is report", () => {
    // A report-only error string proves the delegation path was taken.
    const r = validateSourceFrontmatter(ws.engine, rpt({ related_sources: [] }), "f.md");
    expect(r.errors).toContain("related_sources must contain at least one source ID");
    // report validation never emits the source-only links warning
    expect(r.warnings).not.toContain("Missing links block");
  });

  describe("id prefix vs the initiative's adr_prefix (rule 12)", () => {
    it("flags an ADR whose id carries another initiative's prefix", () => {
      const r = validateSourceFrontmatter(ws.engine, adr({ id: "ADR-OPS-0001" }), "f.md");
      expect(r.errors).toContain('Invalid id "ADR-OPS-0001" for initiative "my-initiative" (expected: ADR-PROJ-NNNN)');
    });

    it("flags a bare RFC id when the initiative mints an infix", () => {
      const r = validateSourceFrontmatter(ws.engine, adr({ doc_type: "rfc", id: "RFC-0007" }), "f.md");
      expect(r.errors).toContain('Invalid id "RFC-0007" for initiative "my-initiative" (expected: RFC-PROJ-NNNN)');
    });

    it("flags a mis-prefixed evidence id", () => {
      const r = validateSourceFrontmatter(ws.engine, adr({ doc_type: "evidence", id: "EVID-OPS-0002" }), "f.md");
      expect(r.errors).toContain(
        'Invalid id "EVID-OPS-0002" for initiative "my-initiative" (expected: EVID-PROJ-NNNN)',
      );
    });

    it("accepts ids minted under the initiative's own prefix", () => {
      for (const [docType, id] of [
        ["adr", "ADR-PROJ-0001"],
        ["rfc", "RFC-PROJ-0001"],
        ["evidence", "EVID-PROJ-0001"],
      ]) {
        const r = validateSourceFrontmatter(ws.engine, adr({ doc_type: docType, id }), "f.md");
        expect(r.errors.filter(e => e.startsWith("Invalid id"))).toEqual([]);
      }
    });

    it("exempts the bare-id types (charter)", () => {
      const r = validateSourceFrontmatter(
        ws.engine,
        {
          doc_type: "charter",
          id: "CHARTER",
          title: "Charter",
          status: "active",
          initiative: "my-initiative",
          date: "2026-01-01",
          links: [],
        },
        "f.md",
      );
      expect(r.errors.filter(e => e.startsWith("Invalid id"))).toEqual([]);
    });

    it("skips the rule when no adr_prefix is resolvable for the initiative", () => {
      // "ghost-initiative" has no manifest and no charter on disk → config null.
      const r = validateSourceFrontmatter(
        ws.engine,
        adr({ id: "ADR-OPS-0001", initiative: "ghost-initiative", tags: [] }),
        "f.md",
      );
      expect(r.errors.filter(e => e.startsWith("Invalid id"))).toEqual([]);
    });
  });
});

// ── validateReportFrontmatter ────────────────────────────────────────────────

describe("validateReportFrontmatter", () => {
  it("accepts a valid open report with no errors", () => {
    const r = validateReportFrontmatter(rpt());
    expect(r.errors).toEqual([]);
  });

  it("flags a malformed RPT id", () => {
    const r = validateReportFrontmatter(rpt({ id: "RPT-12" }));
    // A present-but-malformed id gets its format message, not "Missing required field".
    expect(r.errors.some(e => /Expected RPT-NNNN/.test(e))).toBe(true);
    expect(r.errors).not.toContain("Missing required field: id");
  });

  it("requires related_sources to be non-empty", () => {
    const r = validateReportFrontmatter(rpt({ related_sources: [] }));
    expect(r.errors).toContain("related_sources must contain at least one source ID");
  });

  it("reports a missing related_sources field as a missing required field", () => {
    const r = validateReportFrontmatter(rpt({}, ["related_sources"]));
    expect(r.errors).toContain("Missing required field: related_sources");
  });

  it("requires a resolution block when status is resolved", () => {
    const r = validateReportFrontmatter(rpt({ status: "resolved" }));
    expect(r.errors).toContain('Status is "resolved" but resolution block is missing');
  });

  it("rejects a status the report type does not declare, such as the retired rejected", () => {
    const r = validateReportFrontmatter(rpt({ status: "rejected" }), { statuses: ["open", "resolved"] });
    expect(r.errors).toContain('Invalid status "rejected" (expected: open, resolved)');
  });

  it("warns when a resolution block is present on a non-resolved report", () => {
    const r = validateReportFrontmatter(
      rpt({
        status: "open",
        resolution: { resolved_by: "me", resolved_date: "2026-01-01", action: "no-action-needed" },
      }),
    );
    expect(r.warnings).toContain('resolution block present but status is not "resolved"');
    expect(r.errors).toEqual([]);
  });

  it("rejects the retired rejection block: a declined report is resolved with no-action-needed", () => {
    const r = validateReportFrontmatter(
      rpt({
        status: "open",
        rejection: { rejected_by: "me", rejected_date: "2026-01-01", reason: "no" },
      }),
    );
    expect(r.errors.some(e => e.startsWith("rejection:"))).toBe(true);
  });

  it("allows the cross-initiative sentinel without a non-standard warning", () => {
    const r = validateReportFrontmatter(rpt({ initiative: "cross-initiative" }), {
      validInitiatives: ["my-initiative"],
    });
    expect(r.warnings.some(w => /Non-standard initiative/.test(w))).toBe(false);
  });

  it("warns about a non-standard initiative (mentioning cross-initiative)", () => {
    const r = validateReportFrontmatter(rpt({ initiative: "weird" }), { validInitiatives: ["my-initiative"] });
    expect(r.warnings.some(w => /^Non-standard initiative: "weird".*cross-initiative/.test(w))).toBe(true);
  });

  it("errors when related_sources reference ids absent from the source index", () => {
    const r = validateReportFrontmatter(rpt({ related_sources: ["ADR-PROJ-0001", "ADR-PROJ-9999"] }), {
      sourceIdIndex: new Set(["ADR-PROJ-0001"]),
    });
    expect(r.errors).toContain('related_sources ID "ADR-PROJ-9999" not found in source documents');
    expect(r.errors).not.toContain('related_sources ID "ADR-PROJ-0001" not found in source documents');
  });

  // ── links is not a report field, in any shape ──────────────────────────────
  //
  // The report schema is `.passthrough()`, so an undeclared `links` key used to be
  // accepted silently: never validated, never traversed, never surfaced. Reports
  // reference documents through `related_sources`. The key is now rejected outright
  // rather than redeclared as a flat array, so a report has exactly one reference
  // field. Every case below must name `links` in the message.

  it("rejects a map-shaped links block on a report, naming the field", () => {
    const r = validateReportFrontmatter(rpt({ links: { related: ["ADR-PROJ-0001"] } }));
    expect(r.errors.some(e => e.startsWith("links:"))).toBe(true);
    expect(r.errors.some(e => /related_sources, not links/.test(e))).toBe(true);
  });

  it("rejects a flat links array on a report too — the field does not apply", () => {
    const r = validateReportFrontmatter(rpt({ links: ["ADR-PROJ-0001"] }));
    expect(r.errors.some(e => e.startsWith("links:"))).toBe(true);
  });

  it("rejects an empty or null links block on a report", () => {
    expect(validateReportFrontmatter(rpt({ links: [] })).errors.some(e => e.startsWith("links:"))).toBe(true);
    expect(validateReportFrontmatter(rpt({ links: null })).errors.some(e => e.startsWith("links:"))).toBe(true);
  });

  it("does not require or warn about links on a report that omits it", () => {
    const r = validateReportFrontmatter(rpt());
    expect(r.errors).toEqual([]);
    expect(r.warnings.some(w => /links/.test(w))).toBe(false);
  });

  it("rejects a report's links block through the source-validation entry point as well", () => {
    // validateSourceFrontmatter delegates on doc_type: report, so the rule holds
    // wherever a document is validated, not only on the direct report path.
    const r = validateSourceFrontmatter(ws.engine, rpt({ links: { related: ["ADR-PROJ-0001"] } }), "f.md");
    expect(r.errors.some(e => e.startsWith("links:"))).toBe(true);
    expect(r.warnings).not.toContain("Missing links block");
  });
});

// ── validateWikiFrontmatter ──────────────────────────────────────────────────

describe("validateWikiFrontmatter", () => {
  it("accepts a valid guide page with no errors or warnings", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki(), { parentDir: "guides", fileName: "foo.md" });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it("reports missing required fields", () => {
    const r = validateWikiFrontmatter(ws.engine, {});
    for (const f of [
      "title",
      "summary",
      "initiative",
      "category",
      "intent",
      "sources",
      "last_updated",
      "last_operation",
    ]) {
      expect(r.errors).toContain(`Missing required field: ${f}`);
    }
  });

  it("flags an invalid category", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki({ category: "bogus" }));
    expect(r.errors.some(e => e.startsWith('Invalid category: "bogus" (expected: '))).toBe(true);
  });

  it("flags an invalid intent", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki({ intent: "bogus" }));
    expect(r.errors.some(e => e.startsWith('Invalid intent: "bogus" (expected: '))).toBe(true);
  });

  it("warns when intent differs from the category default", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki({ category: "rule", intent: "execute" }));
    expect(r.warnings).toContain('Intent "execute" differs from category default "enforce" for category "rule"');
  });

  it("errors when the category does not match the parent directory", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki({ category: "rule", intent: "enforce" }), {
      parentDir: "guides",
    });
    expect(r.errors).toContain('Category "rule" expects directory "rules/" but file is in "guides/"');
  });

  it("requires an initiative-overview page to be named overview.md", () => {
    const bad = validateWikiFrontmatter(ws.engine, wiki({ category: "initiative", intent: "orient" }), {
      fileName: "index.md",
    });
    expect(bad.errors).toContain('Initiative overview page must be named "overview.md" (got "index.md")');

    const good = validateWikiFrontmatter(ws.engine, wiki({ category: "initiative", intent: "orient" }), {
      fileName: "overview.md",
    });
    expect(good.errors.some(e => /Initiative overview page must be named/.test(e))).toBe(false);
  });

  it("flags a malformed last_updated date", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki({ last_updated: "01-2026" }));
    expect(r.errors).toContain('Invalid last_updated format: "01-2026" (expected: YYYY-MM-DD)');
  });

  it("flags a source ID that does not match any known pattern", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki({ sources: ["ADR-PROJ-0001", "ADR-NOPE-9999"] }), {
      parentDir: "guides",
    });
    expect(r.errors.some(e => e.startsWith('Invalid source ID format: "ADR-NOPE-9999"'))).toBe(true);
    // the valid one is not flagged
    expect(r.errors.some(e => e.startsWith('Invalid source ID format: "ADR-PROJ-0001"'))).toBe(false);
  });

  it("warns about duplicate source IDs", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki({ sources: ["ADR-PROJ-0001", "ADR-PROJ-0001"] }), {
      parentDir: "guides",
    });
    expect(r.warnings).toContain('Duplicate source ID: "ADR-PROJ-0001"');
  });

  it("warns about agent_refs that do not match the expected pattern", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki({ agent_refs: ["R-01", "bad"] }), { parentDir: "guides" });
    expect(r.warnings.some(w => w.startsWith('agent ref "bad" doesn\'t match the expected pattern'))).toBe(true);
    expect(r.warnings.some(w => /agent ref "R-01"/.test(w))).toBe(false);
  });

  // A page backing a skill/sub-agent/hook has no per-rule id to cite, so the artifact-path form
  // is the only way it can record the back-link. The documented contract always allowed it; the
  // pattern did not, which made the correct usage warn.
  it("accepts an artifact path as an agent_ref", () => {
    const r = validateWikiFrontmatter(
      ws.engine,
      wiki({ agent_refs: ["output/ai/my-initiative-agent/skills/review-skill/SKILL.md"] }),
      { parentDir: "guides" },
    );
    expect(r.warnings.some(w => /agent ref/.test(w))).toBe(false);
  });

  it("accepts an artifact path under a relocated agent root", () => {
    // `agent.root` is per-initiative config, so the pattern must not be anchored to output/ai/.
    const r = validateWikiFrontmatter(
      ws.engine,
      wiki({ agent_refs: ["custom/agent-root/hooks/block-writes/HOOK.md"] }),
      { parentDir: "guides" },
    );
    expect(r.warnings.some(w => /agent ref/.test(w))).toBe(false);
  });

  it("rejects absolute and traversing agent_ref paths", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki({ agent_refs: ["/etc/passwd", "../../secrets/keys.md"] }), {
      parentDir: "guides",
    });
    expect(r.warnings.some(w => /agent ref "\/etc\/passwd"/.test(w))).toBe(true);
    expect(r.warnings.some(w => /agent ref "\.\.\/\.\.\/secrets\/keys\.md"/.test(w))).toBe(true);
  });

  it("warns about sources missing from the source index when checkSources is on", () => {
    const r = validateWikiFrontmatter(ws.engine, wiki({ sources: ["ADR-PROJ-0001", "ADR-PROJ-0002"] }), {
      parentDir: "guides",
      checkSources: true,
      sourceIdIndex: new Set(["ADR-PROJ-0001"]),
    });
    expect(r.warnings).toContain('Source ID "ADR-PROJ-0002" not found in source/ documents');
    expect(r.warnings.some(w => /Source ID "ADR-PROJ-0001" not found/.test(w))).toBe(false);
  });

  it("warns when the page is absent from index.md, and stays quiet when present", () => {
    const missing = validateWikiFrontmatter(ws.engine, wiki(), {
      parentDir: "guides",
      checkIndex: true,
      indexContent: "- something/else.md\n",
      relFromWiki: "guides/foo.md",
    });
    expect(missing.warnings).toContain('Page not found in index.md (looked for "guides/foo.md")');

    const present = validateWikiFrontmatter(ws.engine, wiki(), {
      parentDir: "guides",
      checkIndex: true,
      indexContent: "- guides/foo.md\n",
      relFromWiki: "guides/foo.md",
    });
    expect(present.warnings.some(w => /Page not found in index\.md/.test(w))).toBe(false);
  });
});
