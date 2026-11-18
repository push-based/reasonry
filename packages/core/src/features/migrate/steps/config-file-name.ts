/**
 * Step `config-file-name`: the workspace configuration is wikiphant.config.json.
 *
 * In docs-mcp, the engine's earlier name, the file was docs-mcp.config.json, or
 * .docs-mcp.json as the hidden form. The step runs first, so that every later step reads one name.
 */
import type { MigrationStep } from "../run.js";

const CONFIG = "wikiphant.config.json";
const EARLIER = ["docs-mcp.config.json", ".docs-mcp.json"];

export const configFileName: MigrationStep = {
  id: "config-file-name",
  title: "Name the workspace configuration wikiphant.config.json",
  run(files) {
    if (files.exists(CONFIG)) return;
    const earlier = EARLIER.find(name => files.exists(name));
    if (earlier) files.move(earlier, CONFIG, "renamed: the engine reads wikiphant.config.json");
  },
};
