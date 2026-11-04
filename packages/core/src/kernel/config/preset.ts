/**
 * The workspace preset: a complete workspace the engine ships in
 * `packages/core/examples/default/`. A new workspace starts as a copy of it, and the preset
 * holds the only default values of the configuration (decision 7).
 */
import { join } from "node:path";

/** Absolute path of the preset folder. Resolves the same from src/ and dist/. */
export function presetDir(): string {
  return join(import.meta.dirname, "..", "..", "..", "examples", "default");
}
