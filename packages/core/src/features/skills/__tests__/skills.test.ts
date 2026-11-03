import { describe, it, expect } from "vitest";
import { SKILLS, listSkillNames, getSkillByName } from "../index.js";

// ── Registry ────────────────────────────────────────────────────────────────

describe("skill registry", () => {
  it("ships exactly the three baked-in skills", () => {
    expect(listSkillNames()).toEqual(["corpus-navigation", "interpreting-decisions", "reporting-issues"]);
  });

  it("has unique names", () => {
    const names = listSkillNames();
    expect(new Set(names).size).toBe(names.length);
  });

  it("every skill has description, keywords, and a non-trivial body", () => {
    for (const skill of SKILLS) {
      expect(skill.description.length).toBeGreaterThan(0);
      expect(skill.keywords.length).toBeGreaterThan(0);
      expect(skill.body.length).toBeGreaterThan(200);
    }
  });

  it("looks up by exact name and returns undefined otherwise", () => {
    expect(getSkillByName("corpus-navigation")?.name).toBe("corpus-navigation");
    expect(getSkillByName("nope")).toBeUndefined();
  });
});
