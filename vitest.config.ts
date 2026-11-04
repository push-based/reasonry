import { defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Workspace packages resolve to their src/ through the "@docs-mcp/source" exports
  // condition, so the suite never needs a build and never sees a stale dist/. Tests run
  // in Vite's ssr environment, which has its own condition list.
  ssr: { resolve: { conditions: ["@docs-mcp/source", ...defaultServerConditions] } },
  test: {
    include: ["packages/*/src/**/*.test.ts", "scripts/**/*.test.ts", "tests/**/*.test.ts"],
    // Worker threads, not forked processes. Nothing under test reads or mutates
    // process-global state any more: every core takes an explicit engine, and
    // TempWorkspace builds one over its temp dir without chdir. process.chdir() throws
    // inside a worker thread, so a suite that regressed to cwd would name itself here.
    pool: "threads",
    coverage: {
      provider: "v8",
      include: [
        "packages/core/src/**/*.ts",
        "packages/host/src/**/*.ts",
        "packages/mcp/src/**/*.ts",
        "packages/cli/src/**/*.ts",
      ],
      // Not meaningfully unit-testable in isolation: the stdio entry shims and serve
      // modules, the CLI bin, the package index barrels, and test files.
      exclude: [
        "packages/mcp/src/server-internal.ts",
        "packages/mcp/src/server-external.ts",
        "packages/mcp/src/serve-internal.ts",
        "packages/mcp/src/serve-external.ts",
        "packages/cli/src/validate-file.ts",
        "packages/cli/src/bin.ts",
        "packages/*/src/index.ts",
        "**/__tests__/**",
      ],
    },
  },
});
