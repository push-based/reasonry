/**
 * Step `agents-md`: the workspace's `AGENTS.md` holds only its own rules.
 * The general rules for reading and changing the corpus moved into the engine's
 * `corpus-navigation` and `corpus-maintenance` skills. An `AGENTS.md` byte-identical to a
 * version a workspace template shipped is replaced with the preset's; any other asks:
 * answer `replace` to take the preset's, or `keep` to move the general rules out by hand.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { presetDir } from "../../../kernel/config/preset.js";
import type { MigrationStep } from "../run.js";

const PATH = "AGENTS.md";

/** sha256 of the AGENTS.md versions workspace templates shipped. */
const SHIPPED = new Set([
  "6ecb96bcb666f5d2fd883aab67fb001205bdc8f0081a315891f7481315567cea", // kb-template, before version 1
  "dd1a428d37ef988e7976dcdf17a0aa2c6b1fc2ea08e60d556d09079d84c62261", // kb-template, last version
  "62c84797e13e48874ad750a2af495add99ae56c9f8468c73410f2bf8bc248a6b", // preset, configuration version 1
  "f893adc2d7669851dcbdc1b890b69946889749041b0a673991739c7622ebc27a", // preset, first version
  "e6a73a9a19bb6bbc9c61042bc481dce85534c04ed559fc10078ae7c62d209c4b", // preset, last version of docs-mcp
  "d2a08d55bc22c5318d9c9e49f094b268f9acf904dc26b680af21a8a9fbb7ba4b", // preset, first version after docs-mcp
  "7dfe18bcc8a9c572998cce70362b1d27788a017f6ab22fc7a26b9ce943292316", // preset, last version before Reasonry
]);

export const agentsMd: MigrationStep = {
  id: "agents-md",
  title: "Keep only the workspace's own rules in AGENTS.md",
  run(files, ctx) {
    const text = files.read(PATH);
    const preset = readFileSync(join(presetDir(), PATH), "utf-8");
    if (text === null || text === preset) return;
    const answer = ctx.answer(PATH);
    if (SHIPPED.has(createHash("sha256").update(text).digest("hex")) || answer === "replace") {
      files.write(PATH, preset, "replaced with the preset's: the general rules come from the engine's skills");
    } else if (answer !== "keep") {
      ctx.ask(
        PATH,
        `${PATH} differs from every version a template shipped. Its general rules now come from the engine's skills. Answer "replace" to take the preset's file, or "keep" to edit it by hand.`,
      );
    }
  },
};
