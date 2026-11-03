import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkTemplateConformance, countSentences, extractH2 } from "../template.js";
import { TemplatesSchema } from "../../../kernel/config/schema.js";

const CONTRACTS = TemplatesSchema.parse(undefined);

/** Build an ADR body carrying exactly the sections named. */
function adrBody(sections: string[], filler = "Prose."): string {
  return ["# ADR-PROJ-0001: Title", "", ...sections.flatMap(s => [`## ${s}`, "", filler, ""])].join("\n");
}

const ADR_SECTIONS = ["Context", "Decision", "Consequences", "Alternatives Considered"];
const adrFm = (extra: Record<string, unknown> = {}) => ({
  doc_type: "adr",
  id: "ADR-PROJ-0001",
  title: "Title",
  ...extra,
});

describe("extractH2", () => {
  it("collects H2 headings with their line numbers", () => {
    const h = extractH2(["## One", "text", "## Two"].join("\n"));
    expect(h.map(x => x.text)).toEqual(["One", "Two"]);
    expect(h[0].line).toBe(1);
    expect(h[1].line).toBe(3);
  });

  it("ignores headings inside fenced code blocks", () => {
    const body = ["## Real", "```md", "## Example", "```", "## Also Real"].join("\n");
    expect(extractH2(body).map(x => x.text)).toEqual(["Real", "Also Real"]);
  });

  it("strips emphasis and backticks so formatting is not a difference", () => {
    expect(extractH2("## **Decision**").map(x => x.text)).toEqual(["Decision"]);
    expect(extractH2("## `links` handling").map(x => x.text)).toEqual(["links handling"]);
  });

  it("does not treat H1 or H3 as a section heading", () => {
    expect(extractH2(["# Title", "### Sub"].join("\n"))).toHaveLength(0);
  });
});

describe("countSentences", () => {
  it("counts terminators, not periods", () => {
    expect(countSentences("One thing. Two things. Three.")).toBe(3);
  });

  it("does not count abbreviation periods", () => {
    expect(countSentences("Adopt the flat list, e.g. bare IDs, and drop the map.")).toBe(1);
  });

  it("does not count a decimal point", () => {
    expect(countSentences("The floor is 0.15 for every query.")).toBe(1);
  });

  it("treats an unterminated fragment as one sentence", () => {
    expect(countSentences("A summary with no terminator")).toBe(1);
  });
});

describe("checkTemplateConformance — sections", () => {
  it("passes a document carrying exactly the required sections", () => {
    expect(checkTemplateConformance(adrFm(), adrBody(ADR_SECTIONS), 50, CONTRACTS)).toEqual([]);
  });

  it("reports every missing required section in one warning", () => {
    const w = checkTemplateConformance(adrFm(), adrBody(["Context", "Decision"]), 50, CONTRACTS);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("Consequences");
    expect(w[0]).toContain("Alternatives Considered");
  });

  it("flags a top-level section outside the ADR vocabulary", () => {
    const w = checkTemplateConformance(adrFm(), adrBody([...ADR_SECTIONS, "Applying this"]), 50, CONTRACTS);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("Applying this");
    expect(w[0]).toContain("not a adr section");
  });

  it("accepts the declared optional sections", () => {
    const body = adrBody([...ADR_SECTIONS, "Challenge", "Open Questions", "Links"]);
    expect(checkTemplateConformance(adrFm(), body, 50, CONTRACTS)).toEqual([]);
  });

  it("matches section names case-insensitively", () => {
    const body = adrBody(["Context", "DECISION", "consequences", "Alternatives Considered"]);
    expect(checkTemplateConformance(adrFm(), body, 50, CONTRACTS)).toEqual([]);
  });

  it("resolves an alias to its canonical section silently", () => {
    const rfcBody = [
      "## Summary",
      "## Problem / Current State",
      "## Goals",
      "## Non-goals",
      "## Proposal",
      "## Tradeoffs",
      "## Rollout / Migration Plan",
      "## Risks & Mitigations",
      "## Open Questions",
    ].join("\n\ntext\n\n");
    const w = checkTemplateConformance({ doc_type: "rfc" }, rfcBody, 50, CONTRACTS);
    expect(w).toEqual([]);
  });

  it("does not flag unknown sections for evidence, whose shape follows the measurement", () => {
    const body = ["## What this is", "## The mechanisms", "## Why it works", "## Cross-references"].join(
      "\n\ntext\n\n",
    );
    expect(checkTemplateConformance({ doc_type: "evidence" }, body, 50, CONTRACTS)).toEqual([]);
  });

  it("still requires the two universal evidence sections", () => {
    const w = checkTemplateConformance({ doc_type: "evidence" }, "## Techniques\n\ntext", 50, CONTRACTS);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("What This Evidence Is");
    expect(w[0]).toContain("Links");
  });

  it("checks nothing for a doc_type with no declared contract", () => {
    expect(checkTemplateConformance({ doc_type: "charter" }, "## Anything", 900, CONTRACTS)).toEqual([]);
  });
});

describe("checkTemplateConformance — size", () => {
  it("stays silent at the ceiling and warns above it", () => {
    const body = adrBody(ADR_SECTIONS);
    expect(checkTemplateConformance(adrFm(), body, 250, CONTRACTS)).toEqual([]);
    const w = checkTemplateConformance(adrFm(), body, 251, CONTRACTS);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("251 lines");
    expect(w[0]).toContain("250-line ceiling");
  });

  // The word cap is a knob, deliberately unset in every shipped contract: measured at
  // 60 words it fired on 77% of a real corpus and buried the structural findings.
  it("does not cap summary words by default", () => {
    const summary = Array.from({ length: 200 }, (_, i) => `w${i}`).join(" ") + ".";
    for (const docType of Object.keys(CONTRACTS)) {
      expect(CONTRACTS[docType].summaryMaxWords).toBeUndefined();
    }
    const w = checkTemplateConformance(adrFm({ summary }), adrBody(ADR_SECTIONS), 50, CONTRACTS);
    expect(w).toEqual([]);
  });

  it("honours a word cap when a deployment sets one", () => {
    const contracts = {
      ...CONTRACTS,
      adr: { ...CONTRACTS.adr, summaryMaxWords: 60 },
    };
    const summary = Array.from({ length: 61 }, (_, i) => `w${i}`).join(" ") + ".";
    const w = checkTemplateConformance(adrFm({ summary }), adrBody(ADR_SECTIONS), 50, contracts);
    expect(w.some(x => x.includes("61 words"))).toBe(true);
  });

  it("warns on a summary over the sentence cap", () => {
    const summary = "One. Two. Three. Four. Five. Six. Seven.";
    const w = checkTemplateConformance(adrFm({ summary }), adrBody(ADR_SECTIONS), 50, CONTRACTS);
    expect(w.some(x => x.includes("7 sentences"))).toBe(true);
  });

  it("accepts a summary at exactly the sentence cap", () => {
    const summary = "One. Two. Three. Four. Five. Six.";
    const w = checkTemplateConformance(adrFm({ summary }), adrBody(ADR_SECTIONS), 50, CONTRACTS);
    expect(w.some(x => x.includes("sentences"))).toBe(false);
  });

  it("accepts a summary inside both caps", () => {
    const summary = "Links is a flat array of bare IDs. The typed map is a hard error.";
    expect(checkTemplateConformance(adrFm({ summary }), adrBody(ADR_SECTIONS), 50, CONTRACTS)).toEqual([]);
  });
});

describe("checkTemplateConformance — questions in a stating section", () => {
  const withDecision = (decision: string) =>
    [
      "## Context",
      "text",
      `## Decision`,
      decision,
      "## Consequences",
      "text",
      "## Alternatives Considered",
      "text",
    ].join("\n");

  it("flags a rhetorical question in the Decision section", () => {
    const w = checkTemplateConformance(adrFm(), withDecision("Does restatement buy reliability?"), 50, CONTRACTS);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("poses 1 question");
  });

  it("collapses several questions into one finding with a count", () => {
    const w = checkTemplateConformance(adrFm(), withDecision("Why? How? When?"), 50, CONTRACTS);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("poses 3 questions");
  });

  it("permits questions in Open Questions", () => {
    const body = adrBody(ADR_SECTIONS) + "\n## Open Questions\n\nDoes this hold at n=3?\n";
    expect(checkTemplateConformance(adrFm(), body, 50, CONTRACTS)).toEqual([]);
  });

  it("ignores a question mark inside inline code or a link target", () => {
    const w = checkTemplateConformance(
      adrFm(),
      withDecision("Use `GET /x?y=1` and see [the doc](https://e.com/a?b=c)."),
      50,
      CONTRACTS,
    );
    expect(w).toEqual([]);
  });

  it("ignores a question inside a fenced code block", () => {
    const w = checkTemplateConformance(
      adrFm(),
      withDecision(["```sh", "curl 'x?y'  # ok?", "```"].join("\n")),
      50,
      CONTRACTS,
    );
    expect(w).toEqual([]);
  });
});

// The contract and the human-readable guidance must name the same sections. Without
// this, the config can require a heading no guide shows an author how to write — which
// is exactly how `## What` in the old evid template drifted from the
// `What This Evidence Is` that 124 of 135 evidence documents actually use.
//
// This used to check `.claude/skills/maintain-source/assets/{adr,rfc,evid}-template.md`.
// Those templates are gone: they were a third hand-maintained declaration of a shape the
// config already owned, and `scaffold_document` now projects `required` straight from the
// contract (the scaffold half of the guard lives in mutator.test.ts, against the bytes the
// tool actually writes). What survives here is the half no generator can cover — the body
// guides are the only remaining prose that names sections, and an author reads them while
// writing. A guide calling a section "Alternatives" when the contract says "Alternatives
// Considered" sends the author to a heading `validate` will warn on.
describe("contract ↔ body-guide agreement", () => {
  const GUIDES: Record<string, string> = {
    adr: "adr-mode.md",
    rfc: "rfc-mode.md",
    evidence: "evid-mode.md",
  };

  for (const [docType, file] of Object.entries(GUIDES)) {
    it(`every required ${docType} section is named in ${file}`, () => {
      const path = resolve(
        import.meta.dirname,
        "../../../../../..",
        "plugins/kb-kit/skills/maintain-source/references/body-guides",
        file,
      );
      const text = readFileSync(path, "utf-8").toLowerCase();
      for (const section of CONTRACTS[docType].required) {
        expect(text, `${file} never names the "${section}" section`).toContain(section.toLowerCase());
      }
    });
  }
});

describe("checkTemplateConformance — a named question is not an asked one", () => {
  it("does not count a question inside an emphasised span", () => {
    const body = adrBody(ADR_SECTIONS).replace(
      "## Decision\n",
      "## Decision\n\nEach fact passes one test: *can a coding agent enforce this when generating code?*\n",
    );
    const w = checkTemplateConformance(adrFm({}), body, 50, CONTRACTS);
    expect(w.some(x => x.includes("poses"))).toBe(false);
  });

  it("does not count a question inside a quoted span", () => {
    const body = adrBody(ADR_SECTIONS).replace(
      "## Decision\n",
      '## Decision\n\nA guide answers "how do I do this?" and a rule answers "what constrains this?".\n',
    );
    const w = checkTemplateConformance(adrFm({}), body, 50, CONTRACTS);
    expect(w.some(x => x.includes("poses"))).toBe(false);
  });

  it("still counts a bare unresolved question", () => {
    const body = adrBody(ADR_SECTIONS).replace(
      "## Decision\n",
      "## Decision\n\nShould the engine also validate the manifest? That is not settled here.\n",
    );
    const w = checkTemplateConformance(adrFm({}), body, 50, CONTRACTS);
    expect(w.some(x => x.includes("poses 1 question"))).toBe(true);
  });
});

describe("checkTemplateConformance — questions in a table cell", () => {
  it("does not count a question in a table cell", () => {
    const body = adrBody(ADR_SECTIONS).replace(
      "## Decision\n",
      "## Decision\n\n| # | Check | What it looks for |\n| - | ----- | ----------------- |\n| 1 | Reversals | Has this ground been decided differently before? |\n",
    );
    const w = checkTemplateConformance(adrFm({}), body, 50, CONTRACTS);
    expect(w.some(x => x.includes("poses"))).toBe(false);
  });

  it("still counts a bare question on a line beside a table", () => {
    const body = adrBody(ADR_SECTIONS).replace(
      "## Decision\n",
      "## Decision\n\n| a | b |\n| - | - |\n| Is this settled? | Yes |\n\nBut what about the manifest?\n",
    );
    const w = checkTemplateConformance(adrFm({}), body, 50, CONTRACTS);
    expect(w.some(x => x.includes("poses 1 question"))).toBe(true);
  });
});
