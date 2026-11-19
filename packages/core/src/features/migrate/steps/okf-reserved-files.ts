/**
 * Step `okf-reserved-files`: make the wiki a valid Open Knowledge Format bundle
 *.
 *
 * - `index.md` holds `okf_version` and nothing else: the page catalog it used to
 *   keep is derivable, and the engine no longer checks pages against it. An `index.md`
 *   that declares a version already is left to the step `okf-v0-3`.
 * - `log.md` and `SCHEMA.md` go: the history lives in git, and the wiki's editorial rules
 *   belong to the procedures that write it.
 *
 * A file byte-identical to one a workspace template shipped is replaced or deleted. Any
 * other asks, keyed by its path: answer `replace` (index.md), `delete`, or `keep`.
 */
import { createHash } from "node:crypto";
import type { MigrationStep } from "../run.js";

const CONFIG = "wikiphant.config.json";
const INDEX = '---\nokf_version: "0.3"\n---\n';

/** sha256 of the wiki files workspace templates shipped before version 1. */
const SHIPPED: Record<string, Set<string>> = {
  "index.md": new Set(["061746e5eb4fe5365f8dc6a770913314882c1f6eb9ad9cfe59dfebd806dcd71b"]),
  "log.md": new Set(["a16c938970e27384e7638b988fe90fde712459f78ee0b770db6792d717034129"]),
  "SCHEMA.md": new Set(["d1abba7c4b040ec37b6c924e462fde912d566ded7b89b3b095ddacc145012ca1"]),
};

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

export const okfReservedFiles: MigrationStep = {
  id: "okf-reserved-files",
  title: "Declare the OKF version in wiki/index.md and drop log.md and SCHEMA.md",
  run(files, ctx) {
    const wiki = (JSON.parse(files.read(CONFIG) ?? "{}") as { roots?: { wiki?: string } }).roots?.wiki;
    if (!wiki) return;

    const index = `${wiki}/index.md`;
    const current = files.read(index);
    if (current === null || !/^okf_version:/m.test(current)) {
      const shipped = current === null || SHIPPED["index.md"].has(sha256(current));
      const answer = ctx.answer(index);
      if (shipped || answer === "replace") {
        files.write(index, INDEX, 'declares okf_version: "0.3"; the page catalog is gone');
      } else if (answer !== "keep") {
        ctx.ask(
          index,
          `${index} differs from the shipped catalog. Answer "replace" to reduce it to the OKF version, or "keep".`,
        );
      }
    }

    for (const name of ["log.md", "SCHEMA.md"]) {
      const path = `${wiki}/${name}`;
      const text = files.read(path);
      if (text === null) continue;
      const answer = ctx.answer(path);
      if (SHIPPED[name].has(sha256(text)) || answer === "delete") {
        files.remove(path, "removed: not part of an OKF bundle's contract");
      } else if (answer !== "keep") {
        ctx.ask(path, `${path} differs from the shipped file. Answer "delete" or "keep".`);
      }
    }
  },
};
