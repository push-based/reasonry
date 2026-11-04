import { describe, it, expect } from "vitest";
import { tmpdir } from "node:os";
import { listSkillNames, getSkillByName } from "@docs-mcp/core/features/skills/index.js";
import { createEngine } from "@docs-mcp/core/kernel/engine.js";
import { getSkillTool } from "../get-skill.js";
import { presetConfig } from "@docs-mcp/test-utils";

// get_skill reads nothing from the workspace; any engine will do.
const engine = createEngine({ root: tmpdir(), config: presetConfig() });

describe("get_skill tool", () => {
  it("returns the catalog when called with no name", async () => {
    const res = await getSkillTool(engine).handler({});
    expect(res.isError).toBeFalsy();
    const text = res.content[0].text;
    for (const name of listSkillNames()) {
      expect(text).toContain(name);
    }
  });

  it("returns the skill body when called with a valid name", async () => {
    const res = await getSkillTool(engine).handler({ name: "interpreting-decisions" });
    expect(res.isError).toBeFalsy();
    expect(res.content[0].text).toBe(getSkillByName("interpreting-decisions")!.body);
  });

  it("errors with the available list when the name is unknown", async () => {
    const res = await getSkillTool(engine).handler({ name: "does-not-exist" });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("corpus-navigation");
  });
});
