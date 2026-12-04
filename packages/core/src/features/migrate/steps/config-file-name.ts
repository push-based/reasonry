/**
 * Step `config-file-name`: the workspace configuration is reasonry.config.json.
 *
 * Under the engine's earlier name, docs-mcp, the file was docs-mcp.config.json, or .docs-mcp.json
 * as the hidden form. The step runs first, so that every later step reads one name.
 */
import type { MigrationStep } from "../run.js";

const CONFIG = "reasonry.config.json";
const EARLIER = ["docs-mcp.config.json", ".docs-mcp.json"];

export const configFileName: MigrationStep = {
  id: "config-file-name",
  title: "Name the workspace configuration reasonry.config.json",
  run(files) {
    if (files.exists(CONFIG)) return;
    const earlier = EARLIER.find(name => files.exists(name));
    if (earlier) files.move(earlier, CONFIG, "renamed: the engine reads reasonry.config.json");
  },
};
