/**
 * The name and version the servers report: this engine's, not the workspace's. The
 * workspace's package.json describes the knowledge base, so reading it made a server
 * in a workspace named "reasonry" at 2.0.0 claim to be engine 2.0.0. The engine
 * packages share one version, so this package's package.json carries it, one level up
 * from both src/ and dist/.
 */

import { fileURLToPath } from "node:url";
import { readPackageInfo } from "@push-based/reasonry-host/config.js";

export const ENGINE_INFO = {
  name: "reasonry",
  version: readPackageInfo(fileURLToPath(new URL("..", import.meta.url))).version,
};
