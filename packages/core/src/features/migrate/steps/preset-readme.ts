/**
 * Step `preset-readme`: the workspace's root README names the engine's current commands.
 * A README byte-identical to one an earlier preset shipped is replaced with the preset's.
 * Any other README stays: it is the workspace's own text.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { presetDir } from "../../../kernel/config/preset.js";
import type { MigrationStep } from "../run.js";

const PATH = "README.md";

/** sha256 of the README versions the preset shipped before engine version 4. */
const SHIPPED = new Set([
  "1784d70fadd67887151ab62ef248606043057fdfb9b437a1af3b3649675dd4c2",
  "3e24d5ab118bfd016224e6c8be239bcf840556e8a5ee8d7103a012870dedf1c5",
  "21f8cf192b83271770722d3844f5e4383e3e5efbd7319c0caddc92c5260f6f76",
]);

export const presetReadme: MigrationStep = {
  id: "preset-readme",
  title: "Replace the root README an earlier preset shipped",
  run(files) {
    const text = files.read(PATH);
    if (text === null || !SHIPPED.has(createHash("sha256").update(text).digest("hex"))) return;
    files.write(
      PATH,
      readFileSync(join(presetDir(), PATH), "utf-8"),
      "replaced with the preset's: the commands changed",
    );
  },
};
