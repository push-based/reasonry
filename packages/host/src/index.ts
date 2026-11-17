/**
 * The public surface of the host layer — what `@push-based/wikiphant-host` exports: workspace
 * discovery, engine construction, the instance hook loader, and the git predicate.
 * A sanctioned barrel; no file inside this repository imports from it.
 */

export { parseConfigFlag, discoverConfig, readPackageInfo, type DiscoveredConfig } from "./config.js";
export { createEngineFromDir, type EngineFromDirOptions } from "./engine.js";
export {
  loadHookRegistry,
  loadWorkspaceHooks,
  type LoadHookRegistryOptions,
  type WorkspaceHooks,
} from "./hooks-loader.js";
export { gitVisibleFiles, committableFor, NOT_A_WORK_TREE_WARNING, type Committable } from "./git.js";
