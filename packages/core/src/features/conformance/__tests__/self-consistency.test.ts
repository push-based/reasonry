import { describe, it, expect } from "vitest";
import {
  checkTableTotals,
  checkStatedCounts,
  checkFrontmatterBodyAgreement,
  checkIntraDocument,
} from "../self-consistency.js";

describe("checkTableTotals", () => {
  const table = (rows: string[]) => ["| Bucket | Lines |", "| ------ | ----: |", ...rows].join("\n");

  it("flags a Total row whose column does not sum", () => {
    const w = checkTableTotals(table(["| A | 259 |", "| B | 117 |", "| C | 76 |", "| **Total** | **448** |"]));
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("totals 448");
    expect(w[0]).toContain("sum to 452");
  });

  it("stays silent when the column reconciles", () => {
    expect(checkTableTotals(table(["| A | 259 |", "| B | 117 |", "| C | 76 |", "| **Total** | **452** |"]))).toEqual(
      [],
    );
  });

  it("reads a Total row through bold and code markup", () => {
    expect(checkTableTotals(table(["| A | 1 |", "| B | 1 |", "| `Sum` | 3 |"]))).toHaveLength(1);
  });

  it("tolerates rounding in percentage columns", () => {
    // 57 + 26 + 17 = 100 exactly, but each is a rounded value; 99 must also pass.
    const pct = (total: string) =>
      ["| Bucket | Share |", "| - | - |", "| A | 57% |", "| B | 26% |", "| C | 16% |", `| Total | ${total} |`].join(
        "\n",
      );
    expect(checkTableTotals(pct("100%"))).toEqual([]);
    expect(checkTableTotals(pct("104%"))).toHaveLength(1);
  });

  it("skips a column it cannot read in full", () => {
    const body = ["| Bucket | Lines |", "| - | - |", "| A | 259 |", "| B | about 117 |", "| Total | 999 |"].join("\n");
    expect(checkTableTotals(body)).toEqual([]);
  });

  it("does not treat a descriptive first cell as a Total row", () => {
    const body = ["| Item | N |", "| - | - |", "| A | 1 |", "| B | 2 |", "| Total lines analysed | 99 |"].join("\n");
    expect(checkTableTotals(body)).toEqual([]);
  });

  it("ignores a Total row with fewer than two rows to add up", () => {
    expect(checkTableTotals(table(["| A | 5 |", "| Total | 9 |"]))).toEqual([]);
  });

  it("names the column it checked", () => {
    expect(checkTableTotals(table(["| A | 1 |", "| B | 1 |", "| Total | 5 |"]))[0]).toContain('"Lines"');
  });
});

describe("checkStatedCounts", () => {
  it("flags a stated count that the list below does not match", () => {
    const w = checkStatedCounts(["Three outcomes:", "", "- one", "- two", "- three", "- four"].join("\n"));
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("has 4 items");
  });

  it("stays silent when the count matches", () => {
    expect(checkStatedCounts(["Three outcomes:", "", "- one", "- two", "- three"].join("\n"))).toEqual([]);
  });

  it("counts table rows as items", () => {
    const body = ["The four classes:", "", "| Class | Q |", "| - | - |", "| a | 1 |", "| b | 2 |"].join("\n");
    expect(checkStatedCounts(body)).toHaveLength(1);
  });

  it("does not count a table's Total row as an item", () => {
    const body = ["The two buckets:", "", "| B | N |", "| - | - |", "| a | 1 |", "| b | 2 |", "| Total | 3 |"].join(
      "\n",
    );
    expect(checkStatedCounts(body)).toEqual([]);
  });

  it("ignores partitives — 'two of them' counts a subset, not the list", () => {
    expect(checkStatedCounts(["This enriches two of them:", "", "- a", "- b", "- c"].join("\n"))).toEqual([]);
  });

  it("accepts digits as well as number words", () => {
    expect(checkStatedCounts(["We ran 3 passes:", "", "- a", "- b"].join("\n"))).toHaveLength(1);
  });

  it("ignores a colon line not followed by a list or table", () => {
    expect(checkStatedCounts(["Three outcomes:", "", "Some prose instead."].join("\n"))).toEqual([]);
  });

  it("ignores counts inside fenced code blocks", () => {
    const body = ["```", "Three outcomes:", "", "- a", "```"].join("\n");
    expect(checkStatedCounts(body)).toEqual([]);
  });
});

describe("checkFrontmatterBodyAgreement", () => {
  it("flags an H1 that drops words from the frontmatter title", () => {
    const fm = { id: "EVID-PROJ-0001", title: "A clock, and the six shifts that follow" };
    const w = checkFrontmatterBodyAgreement(fm, "# EVID-PROJ-0001: A clock\n\nBody.");
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("H1 heading");
  });

  it("ignores punctuation-only differences between title and H1", () => {
    const fm = { id: "EVID-PROJ-0002", title: "tome: a plugin, benchmarked" };
    expect(checkFrontmatterBodyAgreement(fm, "# EVID-PROJ-0002: tome — a plugin, benchmarked")).toEqual([]);
  });

  it("says nothing when the body has no H1", () => {
    expect(checkFrontmatterBodyAgreement({ title: "Anything" }, "Just prose.")).toEqual([]);
  });

  it("flags a summary citing a document the body never mentions", () => {
    const fm = { id: "DEC-PROJ-0001", title: "T", summary: "Builds on DEC-PROJ-0009 and Q-PROJ-0002." };
    const w = checkFrontmatterBodyAgreement(fm, "# T\n\nBuilds on DEC-PROJ-0009 only.");
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("Q-PROJ-0002");
    expect(w[0]).not.toContain("DEC-PROJ-0009");
  });

  it("does not require the document to cite its own id in the body", () => {
    const fm = { id: "DEC-PROJ-0001", title: "T", summary: "DEC-PROJ-0001 decides X." };
    expect(checkFrontmatterBodyAgreement(fm, "# T\n\nDecides X.")).toEqual([]);
  });
});

describe("checkIntraDocument", () => {
  it("returns every check's findings together", () => {
    const fm = { id: "EVID-PROJ-0003", title: "Census", summary: "Extends DEC-PROJ-0099." };
    const body = [
      "# EVID-PROJ-0003: Census",
      "",
      "| Bucket | Lines |",
      "| - | - |",
      "| A | 1 |",
      "| B | 1 |",
      "| Total | 5 |",
    ].join("\n");
    expect(checkIntraDocument(fm, body)).toHaveLength(2);
  });

  it("returns nothing for a document that agrees with itself", () => {
    const fm = { id: "EVID-PROJ-0004", title: "Census", summary: "A census." };
    const body = ["# EVID-PROJ-0004: Census", "", "Two buckets:", "", "- A", "- B"].join("\n");
    expect(checkIntraDocument(fm, body)).toEqual([]);
  });
});
