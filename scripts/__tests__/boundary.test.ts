/**
 * Layering oracle. Walks the static import closure of every file and fails the suite
 * when a rule breaks. The first rule is the reason the file exists: the reader
 * server, which serves foreign repositories, has no import path to the hook loader, so
 * it can never execute code from the workspace it reads. The rest keep the workspace
 * packages pointing one way: cli -> mcp -> host -> core.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "..");
const PACKAGES = ["core", "host", "mcp", "cli"] as const;
const src = (pkg: string) => join(ROOT, "packages", pkg, "src");

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** Static, side-effect, and dynamic specifiers, including `export ... from`. */
export function specifiers(src: string): string[] {
  const out: string[] = [];
  for (const m of stripComments(src).matchAll(
    /(?:\bfrom\s*|\bimport\s*\(\s*(?:\/\*[^*]*\*\/\s*)?|\bimport\s+)["']([^"']+)["']/g,
  ))
    out.push(m[1]);
  return out;
}

/**
 * The .ts file a specifier names: a relative path, a package barrel (`@push-based/wikiphant-core`),
 * a package subpath (`@push-based/wikiphant-core/kernel/engine.js`), or the test helper. Null for
 * npm packages and Node.js built-ins.
 */
function resolveSpec(from: string, spec: string): string | null {
  let candidate: string | null = null;
  if (spec.startsWith(".")) candidate = resolve(dirname(from), spec.replace(/\.js$/, ".ts"));
  else if (spec === "@push-based/wikiphant-test-utils") candidate = join(src("test-utils"), "workspace.ts");
  else {
    const m = spec.match(/^@push-based\/wikiphant(?:-([^/]+))?(?:\/(.+)\.js)?$/);
    if (m) candidate = join(src(m[1] ?? "cli"), m[2] ? `${m[2]}.ts` : "index.ts");
  }
  return candidate && existsSync(candidate) ? candidate : null;
}

export function importClosure(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const spec of specifiers(readFileSync(entry, "utf-8"))) {
    const target = resolveSpec(entry, spec);
    if (target) importClosure(target, seen);
  }
  return seen;
}

const rel = (abs: string) => relative(ROOT, abs).split("\\").join("/");
const packageOf = (abs: string): string | null => rel(abs).match(/^packages\/([^/]+)\/src\//)?.[1] ?? null;
const isBuiltin = (spec: string) => spec.startsWith("node:");
const isBarrel = (spec: string) => /^@push-based\/wikiphant(-(core|host|mcp))?$/.test(spec);

describe("boundaries", () => {
  it("the Reader server never reaches the hook loader; the Keeper server does", () => {
    const reader = [...importClosure(join(src("mcp"), "server-reader.ts"))].map(rel);
    expect(reader).not.toContain("packages/host/src/hooks-loader.ts");
    const keeper = [...importClosure(join(src("mcp"), "server-keeper.ts"))].map(rel);
    expect(keeper).toContain("packages/host/src/hooks-loader.ts");
  });

  it("the hook contract and the document runner import nothing from the host", () => {
    for (const file of ["features/hooks/contract.ts", "features/hooks/attachments.ts", "features/hooks/document.ts"]) {
      const closure = [...importClosure(join(src("core"), file))].map(rel);
      expect(
        closure.filter(f => f.startsWith("packages/host/")),
        file,
      ).toEqual([]);
    }
  });

  it("the core (kernel and features) reads nothing from the process and imports nothing from the other packages", () => {
    const offenders: string[] = [];
    for (const file of walk(src("core"))) {
      const text = stripComments(readFileSync(file, "utf-8"));
      if (/\bprocess\.(cwd\(|argv\b|env\b|exit\(|chdir\()/.test(text))
        offenders.push(`${rel(file)}: reads process state`);
      for (const spec of specifiers(text)) {
        const target = resolveSpec(file, spec);
        if (target && packageOf(target) !== "core") offenders.push(`${rel(file)}: imports ${rel(target)}`);
        if (spec.startsWith("@modelcontextprotocol/")) offenders.push(`${rel(file)}: imports the MCP SDK`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("package boundaries", () => {
  const packageFiles = PACKAGES.flatMap(p => walk(src(p)));

  it("host imports only core and node builtins", () => {
    const offenders: string[] = [];
    for (const file of walk(src("host"))) {
      for (const spec of specifiers(stripComments(readFileSync(file, "utf-8")))) {
        const target = resolveSpec(file, spec);
        if (target) {
          const pkg = packageOf(target);
          if (pkg !== "host" && pkg !== "core") offenders.push(`${rel(file)} imports ${rel(target)}`);
        } else if (!isBuiltin(spec)) {
          offenders.push(`${rel(file)} imports ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no file in the repository imports a package barrel", () => {
    const offenders: string[] = [];
    for (const file of walkAll()) {
      for (const spec of specifiers(stripComments(readFileSync(file, "utf-8")))) {
        const target = resolveSpec(file, spec);
        if (isBarrel(spec) || (target && /^packages\/[^/]+\/src\/index\.ts$/.test(rel(target))))
          offenders.push(`${rel(file)} imports ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("mcp never imports cli", () => {
    const offenders: string[] = [];
    for (const file of walk(src("mcp"))) {
      for (const spec of specifiers(stripComments(readFileSync(file, "utf-8")))) {
        const target = resolveSpec(file, spec);
        if (target && packageOf(target) === "cli") offenders.push(`${rel(file)} imports ${rel(target)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("each package barrel re-exports only from its own package", () => {
    for (const pkg of PACKAGES) {
      const index = join(src(pkg), "index.ts");
      for (const spec of specifiers(stripComments(readFileSync(index, "utf-8")))) {
        const target = resolveSpec(index, spec);
        expect(target && packageOf(target), `${pkg}/src/index.ts re-exports ${spec}`).toBe(pkg);
      }
    }
  });

  it("shipped code crosses a package boundary only through a bare @push-based/wikiphant specifier", () => {
    const offenders: string[] = [];
    for (const file of packageFiles) {
      for (const spec of specifiers(stripComments(readFileSync(file, "utf-8")))) {
        if (!spec.startsWith(".")) continue;
        const target = resolveSpec(file, spec);
        if (!target) offenders.push(`${rel(file)} imports ${spec}, which does not resolve`);
        else if (packageOf(target) !== packageOf(file))
          offenders.push(`${rel(file)} imports ${rel(target)} by relative path`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("nothing shipped in a package imports eval or test-utils", () => {
    const offenders: string[] = [];
    for (const file of packageFiles) {
      for (const spec of specifiers(stripComments(readFileSync(file, "utf-8")))) {
        const target = resolveSpec(file, spec);
        if (
          spec === "@push-based/wikiphant-test-utils" ||
          (target && /^(packages\/test-utils|scripts\/eval)\//.test(rel(target)))
        )
          offenders.push(`${rel(file)} imports ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

/** Every .ts file under the packages' src directories and scripts/, tests included. */
function walkAll(): string[] {
  const out: string[] = [];
  for (const pkg of [...PACKAGES, "test-utils"]) walkDir(src(pkg), out, true);
  walkDir(join(ROOT, "scripts"), out, true);
  return out;
}

/** Shipped .ts files under a directory: no __tests__/ and no *.test.ts. */
function walk(dir: string): string[] {
  return walkDir(dir, [], false);
}

function walkDir(dir: string, out: string[], includeTests: boolean): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      if (includeTests || entry.name !== "__tests__") walkDir(full, out, includeTests);
    } else if (full.endsWith(".ts") && (includeTests || !full.endsWith(".test.ts"))) {
      out.push(full);
    }
  }
  return out;
}
