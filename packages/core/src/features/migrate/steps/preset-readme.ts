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

/** sha256 of the README versions the docs-mcp preset shipped, then the Wikiphant preset. */
const SHIPPED = new Set([
  "1784d70fadd67887151ab62ef248606043057fdfb9b437a1af3b3649675dd4c2",
  "3e24d5ab118bfd016224e6c8be239bcf840556e8a5ee8d7103a012870dedf1c5",
  "21f8cf192b83271770722d3844f5e4383e3e5efbd7319c0caddc92c5260f6f76",
  "7fb1951db9804521272a784da3b67dbcc755cf2b666dd48e9554edbc5c0a9d3e",
  "63cceab45b5ade1f0533d8177c83c49e6ba0fc57998f4943021137753997c178",
  "6b57863f554f39c2406fe3e987a7c158f28fc59a54f64d10be30588bce34253f",
  "fa4fea759b3ccae3361dde972ce12276c4c499c5d7ced0625415ae30439fb999",
  "42db5f4506c38d42d87b3da0fc9fb140b42c42db246f16e065b454f37d38f4a9",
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
