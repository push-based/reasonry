/**
 * Step `config-file-name`: the workspace configuration is reasonry.config.json.
 *
 * Under the engine's earlier names, Wikiphant and docs-mcp, the file was wikiphant.config.json or
 * docs-mcp.config.json, or .wikiphant.json or .docs-mcp.json as the hidden form. A Wikiphant
 * configuration also points `$schema` at the Wikiphant package. The step runs first, so that
 * every later step reads one name.
 */
import { CONFIG_SCHEMA_URL } from "../../../kernel/config/json-schema.js";
import type { MigrationStep } from "../run.js";

const CONFIG = "reasonry.config.json";
const EARLIER = ["wikiphant.config.json", ".wikiphant.json", "docs-mcp.config.json", ".docs-mcp.json"];
const EARLIER_SCHEMA_URL =
  /https:\/\/unpkg\.com\/@push-based\/wikiphant-core@\d+\/schema\/wikiphant\.config\.schema\.json/;

export const configFileName: MigrationStep = {
  id: "config-file-name",
  title: "Name the workspace configuration reasonry.config.json",
  run(files) {
    if (!files.exists(CONFIG)) {
      const earlier = EARLIER.find(name => files.exists(name));
      if (earlier) files.move(earlier, CONFIG, "renamed: the engine reads reasonry.config.json");
    }
    const text = files.read(CONFIG);
    if (text !== null && EARLIER_SCHEMA_URL.test(text)) {
      files.write(
        CONFIG,
        text.replace(EARLIER_SCHEMA_URL, CONFIG_SCHEMA_URL),
        "pointed $schema at the Reasonry package",
      );
    }
  },
};
