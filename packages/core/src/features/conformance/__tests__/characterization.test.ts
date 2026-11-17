/**
 * Tests for the conformance feature's markdown readers, now over an mdast parse tree
 * (CommonMark + GFM) rather than the regex-and-one-bit-fence readers this module used to
 * hold. The defects of those readers are fixed by construction: a `~~~` line no longer closes
 * a ```` ``` ```` block, a 4-space indented example is code not content, a GFM table
 * without outer pipes is seen, an escaped pipe stays inside its cell, a loose list keeps
 * its item count, and setext / closing-hash headings are recognised.
 *
 * The former primitive-level pins (splitRow / parseTables / plainText / … cell padding)
 * are gone with the functions they described; the parser owns those shapes now. What
 * remains is the behaviour the checks actually depend on: the warnings checkTableTotals,
 * checkStatedCounts, extractH2 and checkTemplateConformance emit, plus the two subtle pure
 * helpers (numericCell, plainInline) the parser hands its text to.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { join } from "node:path";
import { numericCell, plainInline, totalRowIndex, type NumericCell } from "../markdown.js";
import { checkTableTotals, checkStatedCounts } from "../self-consistency.js";
import { checkTemplateConformance, extractH2 } from "../template.js";
import { TempWorkspace, presetConfig } from "@push-based/wikiphant-test-utils";
import { templateContracts } from "../../../kernel/config/types.js";

const md = (...lines: string[]) => lines.join("\n");

/** The shipped contracts, read from the preset so no test depends on the ambient cwd. */
const CONTRACTS = templateContracts(presetConfig());

describe("plainInline — markup stripped to bare text", () => {
  it("unwraps emphasis, code, strikethrough and inline links", () => {
    expect(plainInline("**Total**")).toBe("Total");
    expect(plainInline("`Sum`")).toBe("Sum");
    expect(plainInline("~~gone~~")).toBe("gone");
    expect(plainInline("see [the doc](https://e.com/a?b=c) now")).toBe("see the doc now");
    expect(plainInline("   padded   ")).toBe("padded");
  });

  it("keeps a character that never delimits a span — the parser's win over the old strip", () => {
    expect(plainInline("snake_case_id")).toBe("snake_case_id");
    expect(plainInline("~/home")).toBe("~/home");
    expect(plainInline("a*b")).toBe("a*b");
  });

  it("reduces an image to its alt text", () => {
    expect(plainInline("![alt](img.png)")).toBe("alt");
  });
});

describe("numericCell", () => {
  it("reads integers, decimals, negatives and thousands separators", () => {
    expect(numericCell("452")).toEqual<NumericCell>({ value: 452, isPercent: false });
    expect(numericCell("3.5")).toEqual<NumericCell>({ value: 3.5, isPercent: false });
    expect(numericCell("-5")).toEqual<NumericCell>({ value: -5, isPercent: false });
    expect(numericCell("1,234")).toEqual<NumericCell>({ value: 1234, isPercent: false });
    expect(numericCell("  8  ")).toEqual<NumericCell>({ value: 8, isPercent: false });
    expect(numericCell("007")).toEqual<NumericCell>({ value: 7, isPercent: false });
  });

  it("flags a percentage and drops the sign, tolerating a space before it", () => {
    expect(numericCell("57%")).toEqual<NumericCell>({ value: 57, isPercent: true });
    expect(numericCell("0.5%")).toEqual<NumericCell>({ value: 0.5, isPercent: true });
    expect(numericCell("5 %")).toEqual<NumericCell>({ value: 5, isPercent: true });
  });

  it("returns null for every cell it cannot read in full", () => {
    for (const cell of ["", "   ", "-", "%", "N/A", "about 117", "12 items", "1e3", "1.2.3", "+7", "$1,234"]) {
      expect(numericCell(cell), `expected null for ${JSON.stringify(cell)}`).toBeNull();
    }
  });

  it("rejects a comma that is not a thousands separator, and an underscore separator", () => {
    // A stray comma ("1,2,3") or an underscore ("1_000") is not a number; a column this
    // cannot read in full must not be summed.
    expect(numericCell("1,2,3")).toBeNull();
    expect(numericCell("1_000")).toBeNull();
  });
});

describe("totalRowIndex", () => {
  it("returns the first row whose whole first cell is a total label", () => {
    expect(
      totalRowIndex([
        [" A ", " 1 "],
        [" **Total** ", " 2 "],
      ]),
    ).toBe(-1); // markup is not stripped here
    expect(totalRowIndex([["Total", "2"]])).toBe(0);
    expect(totalRowIndex([["Totals", "2"]])).toBe(0);
    expect(totalRowIndex([["TOTAL", "2"]])).toBe(0);
    expect(totalRowIndex([["Sum", "2"]])).toBe(0);
    expect(
      totalRowIndex([
        ["A", "1"],
        ["Total", "2"],
        ["Sum", "3"],
      ]),
    ).toBe(1);
  });

  it("returns -1 when the label is only part of the cell, or there is no row at all", () => {
    expect(totalRowIndex([["Total lines analysed", "2"]])).toBe(-1);
    expect(totalRowIndex([["Total:", "2"]])).toBe(-1);
    expect(totalRowIndex([])).toBe(-1);
    expect(totalRowIndex([[]])).toBe(-1);
  });
});

describe("checkTableTotals", () => {
  it("warns when a Total row does not match the column beneath it", () => {
    expect(checkTableTotals(md("| Bucket | Lines |", "| - | - |", "| A | 1 |", "| B | 1 |", "| Total | 5 |"))).toEqual([
      'Table at line 1: column "Lines" totals 5 but its 2 rows sum to 2',
    ]);
  });

  it("tolerates rounded percentage columns that sum within 0.5 per row", () => {
    expect(
      checkTableTotals(
        md("| Bucket | Share |", "| - | - |", "| A | 57% |", "| B | 26% |", "| C | 17% |", "| Total | 100% |"),
      ),
    ).toEqual([]);
  });

  it("does not read a table inside an indented code block — it is not content", () => {
    // Finding 9/13: the parser sees the 4-space indent as code, so no false warning.
    expect(
      checkTableTotals(
        md(
          "Example:",
          "",
          "    | Bucket | Lines |",
          "    | - | - |",
          "    | A | 1 |",
          "    | B | 1 |",
          "    | Total | 5 |",
        ),
      ),
    ).toEqual([]);
  });

  it("does not read a table inside a ``` fence that contains a ~~~ line", () => {
    // Finding 8: a typed fence — the ~~~ does not close the ``` block, so it is all code.
    expect(
      checkTableTotals(
        md(
          "```md",
          "| Bucket | Lines |",
          "| - | - |",
          "| A | 1 |",
          "| B | 1 |",
          "| Total | 5 |",
          "~~~",
          "| Bucket | Lines |",
          "| - | - |",
          "| A | 1 |",
          "| B | 1 |",
          "| Total | 7 |",
          "```",
        ),
      ),
    ).toEqual([]);
  });

  it("catches a wrong total whose row carries an escaped pipe", () => {
    // Finding 6: `\|` is one literal pipe inside the cell, so the numbers stay in column 2.
    expect(
      checkTableTotals(md("| Bucket | Lines |", "| - | - |", "| a \\| b | 10 |", "| c | 20 |", "| Total | 99 |")),
    ).toEqual(['Table at line 1: column "Lines" totals 99 but its 2 rows sum to 30']);
  });

  it("cannot read a column when an unescaped pipe in a code span splits the cell (GFM)", () => {
    // GFM requires a pipe inside a table cell — even inside a code span — to be escaped;
    // an unescaped one splits the cell, so the Lines column becomes unreadable and the
    // check declines to sum it rather than sum the wrong numbers.
    expect(
      checkTableTotals(md("| Bucket | Lines |", "| - | - |", "| `a|b` | 10 |", "| c | 20 |", "| Total | 99 |")),
    ).toEqual([]);
  });

  it("catches a wrong total in a GFM table written without outer pipes", () => {
    // Finding 10: leading/trailing pipes are optional in GFM; the parser sees the table.
    expect(checkTableTotals(md("Bucket | Lines", "------ | -----", "A | 1", "B | 1", "Total | 5"))).toEqual([
      'Table at line 1: column "Lines" totals 5 but its 2 rows sum to 2',
    ]);
  });

  it("names a column by index when the header row is shorter than the body rows", () => {
    expect(checkTableTotals(md("| A |", "| - |", "| 1 | 5 |", "| 2 | 5 |", "| Total | 11 |"))).toEqual([
      'Table at line 1: column "column 2" totals 11 but its 2 rows sum to 10',
    ]);
    expect(checkTableTotals(md("| A |  |", "| - | - |", "| 1 | 5 |", "| 2 | 5 |", "| Total | 11 |"))).toEqual([
      'Table at line 1: column "column 2" totals 11 but its 2 rows sum to 10',
    ]);
  });
});

describe("checkStatedCounts", () => {
  it("warns when a stated count does not match the list below it", () => {
    expect(checkStatedCounts(md("Three outcomes:", "", "- a", "- b"))).toEqual([
      'Line 1: states "Three outcomes" but the list below it has 2 items',
    ]);
  });

  it("warns when a stated count does not match the table below it", () => {
    expect(checkStatedCounts(md("Two rows:", "", "| A | B |", "| - | - |", "| 1 | 2 |"))).toEqual([
      'Line 1: states "Two rows" but the table below it has 1 item',
    ]);
  });

  it("counts a loose list correctly, so a correct document does not warn", () => {
    // Finding 12: the indented continuation paragraph keeps the loose list open, so this
    // is a three-item list and matches the stated count.
    expect(
      checkStatedCounts(md("Three outcomes:", "", "- a", "", "  a continuation paragraph", "", "- b", "", "- c")),
    ).toEqual([]);
  });

  it("counts nested items correctly, so a two-level list does not warn", () => {
    expect(checkStatedCounts(md("Three outcomes:", "", "- a", "  - a1", "  - a2", "- b", "- c"))).toEqual([]);
  });

  it("ignores a partitive count — 'two of them' is a subset, not the whole list", () => {
    expect(checkStatedCounts(md("two of them:", "", "- a", "- b", "- c"))).toEqual([]);
  });

  it("reads nothing inside a ~~~ fence, or a ``` fence a ~~~ line does not close", () => {
    expect(checkStatedCounts(md("~~~", "Three outcomes:", "", "- a", "~~~"))).toEqual([]);
    // Finding 8/17: the ~~~ does not close the ``` block, so 'Three more' is code too.
    expect(
      checkStatedCounts(md("```md", "Three outcomes:", "", "- a", "~~~", "Three more:", "", "- a", "```")),
    ).toEqual([]);
  });

  it("says nothing about a count and list both inside an indented code block", () => {
    expect(checkStatedCounts(md("    Three outcomes:", "", "    - a"))).toEqual([]);
  });
});

describe("extractH2", () => {
  it("recognises a setext H2 (text over dashes)", () => {
    // Finding 15: `Decision` over `--------` is an H2 in CommonMark.
    expect(extractH2(md("Decision", "--------", "text"))).toEqual([{ text: "Decision", line: 1 }]);
  });

  it("strips ATX closing hashes from the heading text", () => {
    // Finding 16: trailing hashes close the heading; they are not its text.
    expect(extractH2("## Decision ##")).toEqual([{ text: "Decision", line: 1 }]);
  });

  it("uses a typed fence: a ~~~ line does not close a ``` block", () => {
    expect(extractH2(md("~~~", "## Inside", "~~~", "## Outside"))).toEqual([{ text: "Outside", line: 4 }]);
    // Finding 17: ## A and ## B are inside the ``` block; only ## C is a real heading.
    expect(extractH2(md("```md", "## A", "~~~", "## B", "```", "## C"))).toEqual([{ text: "C", line: 6 }]);
  });

  it("requires a space after the hashes, and treats a 4-space indent as code", () => {
    expect(extractH2("##Decision")).toEqual([]);
    expect(extractH2(md("prose", "", "    ## Example"))).toEqual([]);
    // CommonMark allows up to three spaces of indentation before an ATX heading.
    expect(extractH2("  ## Decision")).toEqual([{ text: "Decision", line: 1 }]);
  });

  it("lets checkTemplateConformance see required sections written setext-style", () => {
    // Finding 15 downstream: Context and Decision are recognised, so only the two written
    // as neither ATX nor setext are reported missing.
    const body = md(
      "# DEC-PROJ-0001: Title",
      "",
      "Context",
      "-------",
      "",
      "text",
      "",
      "Decision",
      "--------",
      "",
      "text",
    );
    expect(
      checkTemplateConformance({ doc_type: "decision", id: "DEC-PROJ-0001", title: "Title" }, body, 50, CONTRACTS),
    ).toEqual(['Template: missing required sections "## Consequences", "## Alternatives Considered"']);
  });
});

describe("checkTemplateConformance — contracts when the caller passes none", () => {
  let ws: TempWorkspace;

  /** The preset with every template removed and a memo type that carries the only one. */
  function memoOnlyConfig() {
    const config = presetConfig();
    for (const block of Object.values(config.types)) delete block.template;
    config.types.memo = {
      label: "Memo",
      id: { start: "MEMO", form: "numbered" },
      folder: "memos",
      statuses: [{ name: "draft", live: true }],
      template: {
        required: ["Position"],
        optional: [],
        aliases: {},
        flagUnknown: true,
        maxLines: 5,
        noQuestionsIn: [],
      },
    };
    return config;
  }

  // Written in beforeAll, not at collection time: the constructor chdir()s, and doing
  // that while other describes are still being collected would point every
  // config-reading call in the file at this fixture.
  beforeAll(() => {
    ws = new TempWorkspace();
    ws.writeRaw(join(ws.root, "wikiphant.config.json"), JSON.stringify(memoOnlyConfig()));
    ws.reloadConfig();
  });

  afterAll(() => ws.cleanup());

  it("reads the deployment's contract from config, ceiling and section vocabulary alike", () => {
    const body = md("## Position", "", "text", "", "## Aside", "", "text");
    expect(checkTemplateConformance({ doc_type: "memo" }, body, 9, templateContracts(ws.engine.config))).toEqual([
      'Template: "## Aside" (body line 5) is not a memo section — ' +
        "fold it into the section it qualifies, or declare it in config types.memo.template.optional",
      "Template: 9 lines exceeds the 5-line ceiling for memo — " +
        "split it, or move the argument to an open question and the measurement to an evidence document",
    ]);
  });

  it("checks nothing for a doc type whose block carries no template", () => {
    // The configuration is the whole contract: a type with no template entry is not
    // checked, whatever the preset ships for it.
    expect(
      checkTemplateConformance(
        { doc_type: "decision" },
        "## Nothing Required Here",
        900,
        templateContracts(ws.engine.config),
      ),
    ).toEqual([]);
  });
});
