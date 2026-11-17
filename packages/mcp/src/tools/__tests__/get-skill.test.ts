import { describe, it, expect } from "vitest";
import { tmpdir } from "node:os";
import { getSkillByName } from "@push-based/wikiphant-core/features/skills/index.js";
import { createEngine } from "@push-based/wikiphant-core/kernel/engine.js";
import { getSkillTool } from "../get-skill.js";
import { presetConfig } from "@push-based/wikiphant-test-utils";

// get_skill reads only the configuration; any workspace will do.
const engine = createEngine({ root: tmpdir(), config: presetConfig() });

describe("get_skill tool", () => {
  it("lists every skill on the Keeper server and two on the Reader one", async () => {
    const keeper = (await getSkillTool(engine, "keeper").handler({})).content[0].text;
    const reader = (await getSkillTool(engine, "reader").handler({})).content[0].text;
    for (const name of ["corpus-navigation", "reporting-issues", "corpus-maintenance"]) {
      expect(keeper).toContain(`## ${name}`);
    }
    expect(reader).toContain("## corpus-navigation");
    expect(reader).not.toContain("corpus-maintenance");
  });

  it("returns the skill body rendered for the workspace configuration", async () => {
    const res = await getSkillTool(engine, "reader").handler({ name: "corpus-navigation" });
    expect(res.isError).toBeFalsy();
    expect(res.content[0].text).toBe(getSkillByName("corpus-navigation")!.body(engine.config));
  });

  it("errors with the available list for an unknown skill or one the server doesn't serve", async () => {
    const res = await getSkillTool(engine, "reader").handler({ name: "corpus-maintenance" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("Available skills: corpus-navigation, reporting-issues");
  });
});
