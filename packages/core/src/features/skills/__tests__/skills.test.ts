import { describe, it, expect } from "vitest";
import { presetConfig } from "@push-based/wikiphant-test-utils";
import { SKILLS, listSkillNames, getSkillByName, skillsFor } from "../index.js";

// ── Registry ────────────────────────────────────────────────────────────────

describe("skill registry", () => {
  it("ships three skills, and the Reader server serves two of them", () => {
    expect(listSkillNames()).toEqual(["corpus-navigation", "reporting-issues", "corpus-maintenance"]);
    expect(skillsFor("reader").map(s => s.name)).toEqual(["corpus-navigation", "reporting-issues"]);
    expect(skillsFor("keeper").map(s => s.name)).toEqual(listSkillNames());
  });

  it("every skill has description, keywords, and a non-trivial body", () => {
    for (const skill of SKILLS) {
      expect(skill.description.length).toBeGreaterThan(0);
      expect(skill.keywords.length).toBeGreaterThan(0);
      expect(skill.body(presetConfig()).length).toBeGreaterThan(200);
    }
  });

  it("looks up by exact name and returns undefined otherwise", () => {
    expect(getSkillByName("corpus-navigation")?.name).toBe("corpus-navigation");
    expect(getSkillByName("nope")).toBeUndefined();
  });
});

// ── Bodies come from the configuration ────────────────────────

describe("skill bodies", () => {
  it("list the workspace's own statuses, and only those", () => {
    const config = presetConfig();
    config.types.decision.statuses = [
      { name: "proposal", live: true },
      { name: "adopted", live: true },
      { name: "dropped", live: false },
    ];
    for (const skill of SKILLS) {
      const body = skill.body(config);
      expect(body, skill.name).not.toMatch(/`(draft|accepted)`/);
    }
    const nav = getSkillByName("corpus-navigation")!.body(config);
    expect(nav).toContain("| `decision` | `adopted` | yes | Current. Act on it. |");
    expect(nav).toContain("| `decision` | `dropped` | no |");
    expect(nav).toContain("| `decision` | `proposal` | yes | A proposed answer, not yet binding.");
  });

  it("give a report's ID without an initiative prefix, as report_issue creates it", () => {
    const nav = getSkillByName("corpus-navigation")!.body(presetConfig());
    expect(nav).toContain(
      "| `report` | An agent-filed issue about source documents | `RPT-NNNN`, such as `RPT-0001` |",
    );
    expect(nav).toContain("`DEC-<PREFIX>-NNNN`, such as `DEC-VT-0001`");
    expect(nav).not.toContain("RPT-<PREFIX>");
  });

  it("carry the consumer rules into corpus-navigation and the mutation rules into corpus-maintenance", () => {
    const nav = getSkillByName("corpus-navigation")!.body(presetConfig());
    expect(nav).toContain("## When you consult the knowledge base from another project");
    expect(nav).toContain("## Following links correctly");
    const maintenance = getSkillByName("corpus-maintenance")!.body(presetConfig());
    expect(maintenance).toContain("## Let the tools decide what they already decide");
    expect(maintenance).toContain("## Ask first");
  });
});
