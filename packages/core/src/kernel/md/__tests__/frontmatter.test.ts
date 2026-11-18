import { describe, it, expect } from "vitest";
import { parseFrontmatter } from "../frontmatter.js";
import type { Frontmatter } from "../../types.js";

/** Narrow a parsed `links` field to the flat-list shape — the only valid shape. */
function linkList(fm: Frontmatter | null): unknown[] {
  const links = fm?.links;
  if (!Array.isArray(links)) {
    throw new Error(`expected a flat links array, got ${JSON.stringify(links)}`);
  }
  return links;
}

// ── parseFrontmatter ────────────────────────────────────────────────────────

describe("parseFrontmatter", () => {
  it("returns null when no frontmatter block found", () => {
    expect(parseFrontmatter("# Just a heading\nSome text.")).toBeNull();
  });

  it("parses a full decision frontmatter", () => {
    const content = `---
doc_type: decision
id: DEC-PROJ-0001
title: "Example Decision"
status: accepted
initiative: "my-initiative"

tags: ["topic/performance", "topic/security", "kind/decision"]
owners: ["Team Alpha"]
reviewers: ["Team Beta", "Team Gamma"]
date: 2026-02-04
links:
  ["DEC-PROJ-0002", "DEC-PROJ-0003", "DEC-PROJ-0005", "DEC-PROJ-0032", "DEC-PROJ-0034"]
---

# Body content here`;

    const fm = parseFrontmatter(content);
    expect(fm).not.toBeNull();
    expect(fm!.doc_type).toBe("decision");
    expect(fm!.id).toBe("DEC-PROJ-0001");
    expect(fm!.title).toBe("Example Decision");
    expect(fm!.status).toBe("accepted");
    expect(fm!.initiative).toBe("my-initiative");
    expect(fm!.tags).toEqual(["topic/performance", "topic/security", "kind/decision"]);
    expect(fm!.owners).toEqual(["Team Alpha"]);
    expect(fm!.reviewers).toEqual(["Team Beta", "Team Gamma"]);
    expect(fm!.date).toBe("2026-02-04");
    expect(fm!.links).toBeDefined();
    expect(linkList(fm)).toEqual(["DEC-PROJ-0002", "DEC-PROJ-0003", "DEC-PROJ-0005", "DEC-PROJ-0032", "DEC-PROJ-0034"]);
  });

  it("parses an open question frontmatter", () => {
    const content = `---
doc_type: question
id: Q-PROJ-0001
title: "Overview / Primary Approach"
status: draft
initiative: "other-initiative"
tags: ["topic/performance", "kind/decision"]
owners: ["Team Alpha"]
reviewers: ["Team Beta"]
date: 2026-02-03
links: []
---

# Q-PROJ-0001`;

    const fm = parseFrontmatter(content);
    expect(fm).not.toBeNull();
    expect(fm!.doc_type).toBe("question");
    expect(fm!.id).toBe("Q-PROJ-0001");
    expect(fm!.tags).toEqual(["topic/performance", "kind/decision"]);
    expect(linkList(fm)).toEqual([]);
  });

  it("parses a charter with adr_prefix", () => {
    const content = `---
doc_type: charter
id: CHARTER
title: "My Initiative Charter"
status: active
initiative: "my-initiative"
adr_prefix: "ADR-PROJ"
owners: ["Team Alpha", "Team Beta"]
reviewers: ["Team Beta", "Team Gamma"]
date: 2026-04-05
links:
  - ../evidence/EVID-PROJ-0003-benchmark-results.md
  - ../evidence/EVID-PROJ-0011-rollout-results.md
---

# Charter`;

    const fm = parseFrontmatter(content);
    expect(fm).not.toBeNull();
    expect(fm!.doc_type).toBe("charter");
    expect(fm!.adr_prefix).toBe("ADR-PROJ");
    expect(linkList(fm)).toEqual([
      "../evidence/EVID-PROJ-0003-benchmark-results.md",
      "../evidence/EVID-PROJ-0011-rollout-results.md",
    ]);
  });

  it("parses evidence frontmatter", () => {
    const content = `---
doc_type: evidence
id: EVID-PROJ-0002
title: "Baseline Benchmarks"
status: draft
initiative: "other-initiative"
tags: ["topic/performance", "kind/process"]
owners: ["Team Alpha"]
reviewers: ["Team Beta"]
date: 2026-02-03
links: []
---

# EVID-PROJ-0002`;

    const fm = parseFrontmatter(content);
    expect(fm).not.toBeNull();
    expect(fm!.doc_type).toBe("evidence");
    expect(fm!.id).toBe("EVID-PROJ-0002");
  });

  it("preserves the body after frontmatter", () => {
    const content = `---
doc_type: decision
id: DEC-PROJ-0001
title: "Test"
status: draft
initiative: "my-initiative"
date: 2026-01-01
---

# Heading

Content here.`;

    const fm = parseFrontmatter(content);
    expect(fm).not.toBeNull();
    // parseFrontmatter only returns the frontmatter, not the body
    // body extraction is handled separately in walkMarkdown
  });

  it("handles multi-line block links mixing paths and IDs", () => {
    const content = `---
doc_type: charter
id: TEST
title: "Test"
status: active
initiative: "my-initiative"
date: 2026-01-01
links:
  - ../evidence/EVID-PROJ-0003.md
  - ../evidence/EVID-PROJ-0011.md
  - DEC-PROJ-0001
---`;

    const fm = parseFrontmatter(content);
    expect(fm).not.toBeNull();
    expect(linkList(fm)).toEqual(["../evidence/EVID-PROJ-0003.md", "../evidence/EVID-PROJ-0011.md", "DEC-PROJ-0001"]);
  });

  // ── Flat links shape ──────────────────────────────────────────────────────

  it("parses a flat, untyped links list", () => {
    const content = `---
doc_type: decision
id: DEC-PROJ-0010
title: "Flat links"
status: accepted
initiative: "my-initiative"
date: 2026-01-01
links: ["DEC-PROJ-0002", "EVID-PROJ-0003"]
---`;

    const fm = parseFrontmatter(content);
    expect(fm!.links).toEqual(["DEC-PROJ-0002", "EVID-PROJ-0003"]);
  });

  it("parses a flat links list written as a YAML block sequence", () => {
    const content = `---
doc_type: decision
id: DEC-PROJ-0011
title: "Flat block links"
status: accepted
initiative: "my-initiative"
date: 2026-01-01
links:
  - DEC-PROJ-0002
  - EVID-PROJ-0003
---`;

    const fm = parseFrontmatter(content);
    expect(fm!.links).toEqual(["DEC-PROJ-0002", "EVID-PROJ-0003"]);
  });

  it("keeps an empty flat links list as an array, not an empty map", () => {
    const content = `---
doc_type: decision
id: DEC-PROJ-0012
title: "No links yet"
status: draft
initiative: "my-initiative"
date: 2026-01-01
links: []
---`;

    const fm = parseFrontmatter(content);
    expect(linkList(fm)).toEqual([]);
  });

  it("parses the new top-level succeeded_by / resolves / refined_by arrays", () => {
    const content = `---
doc_type: decision
id: DEC-PROJ-0013
title: "Retired"
status: superseded
initiative: "my-initiative"
date: 2026-01-01
succeeded_by: ["DEC-PROJ-0020", "DEC-PROJ-0021"]
resolves: ["Q-PROJ-0001"]
refined_by: ["DEC-PROJ-0030"]
links: []
---`;

    const fm = parseFrontmatter(content);
    expect(fm!.succeeded_by).toEqual(["DEC-PROJ-0020", "DEC-PROJ-0021"]);
    expect(fm!.resolves).toEqual(["Q-PROJ-0001"]);
    expect(fm!.refined_by).toEqual(["DEC-PROJ-0030"]);
  });

  // ── Coercion hazard ───────────────────────────────────────────────────────
  // A map written into a link array used to be String()-coerced to the literal
  // "[object Object]", which then failed xref validation as an unresolvable ID.
  // The parser must hand the shape violation to the schema layer intact.

  it("hands a retired map-shaped links block to the schema untouched", () => {
    // The parser has no map branch any more. It must NOT flatten, coerce or
    // stringify the map — it stores it verbatim so LinksSchema can reject it
    // with a shape error (see lib/__tests__/schemas.test.ts).
    const content = `---
doc_type: decision
id: DEC-PROJ-0014
title: "Malformed"
status: accepted
initiative: "my-initiative"
date: 2026-01-01
links:
  related: ["DEC-PROJ-0002"]
  evidence: []
---`;

    const fm = parseFrontmatter(content);
    expect(Array.isArray(fm!.links)).toBe(false);
    expect(fm!.links).toEqual({ related: ["DEC-PROJ-0002"], evidence: [] });
    expect(JSON.stringify(fm!.links)).not.toContain("[object Object]");
  });

  it("does not stringify a non-scalar entry inside a flat links list", () => {
    const content = `---
doc_type: decision
id: DEC-PROJ-0015
title: "Malformed flat"
status: accepted
initiative: "my-initiative"
date: 2026-01-01
links:
  - DEC-PROJ-0002
  - id: DEC-PROJ-0003
---`;

    const fm = parseFrontmatter(content);
    const links = linkList(fm);
    expect(links).toEqual(["DEC-PROJ-0002", { id: "DEC-PROJ-0003" }]);
    expect(links).not.toContain("[object Object]");
  });

  it("still coerces scalar link entries to strings", () => {
    // Unquoted dates and numbers are real YAML hazards in hand-edited frontmatter;
    // they stay stringified so they read as (broken) IDs rather than crashing.
    const content = `---
doc_type: decision
id: DEC-PROJ-0016
title: "Scalars"
status: accepted
initiative: "my-initiative"
date: 2026-01-01
links:
  - 2026-01-01
  - 42
---`;

    const fm = parseFrontmatter(content);
    expect(linkList(fm)).toEqual(["2026-01-01", "42"]);
  });

  it("handles empty tags block", () => {
    const content = `---
doc_type: decision
id: DEC-PROJ-0099
title: "Test"
status: draft
initiative: "my-initiative"
tags: []
date: 2026-01-01
---`;

    const fm = parseFrontmatter(content);
    expect(fm).not.toBeNull();
    expect(fm!.tags).toEqual([]);
  });
});
