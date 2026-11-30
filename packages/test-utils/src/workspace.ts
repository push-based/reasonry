// ── Shared test helper: an isolated, config-driven temp workspace ────────────
//
// Builds a real on-disk workspace in a temp dir and an engine over it. Nothing here
// touches the process: no chdir, no global reset. Two workspaces can coexist in one
// test file, and two test files can share a worker.
//
// NOTE: not a `*.test.ts` file, so vitest does not collect it as a suite.

import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { presetDir } from "@push-based/wikiphant-core/kernel/config/preset.js";
import type { WikiphantConfig } from "@push-based/wikiphant-core/kernel/config/schema.js";
import { templateContracts } from "@push-based/wikiphant-core/kernel/config/types.js";
import { createEngineFromDir } from "@push-based/wikiphant-host/engine.js";
import type { Engine } from "@push-based/wikiphant-core/kernel/engine.js";

export interface InitiativeSpec {
  /** The initiative's ID prefix: "PROJ" in DEC-PROJ-0001. Default "PROJ". */
  prefix?: string;
  /** The work the initiative governs. Default "Work the test corpus governs." */
  domain?: string;
  tags?: string[];
  recommends?: string[];
  name?: string;
  /** Hook module path, relative to the initiative directory. */
  hooks?: string;
}

/** Serialize a frontmatter object to a YAML block used by fixture docs.
 *  Supports scalars, string arrays (inline JSON), and one level of nested
 *  objects whose values are scalars or string arrays (links / provenance /
 *  resolution / rejection). Deliberately small — fixtures only need these shapes. */
function toYaml(fm: Record<string, unknown>, indent = ""): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(fm)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      lines.push(`${indent}${key}: ${JSON.stringify(value)}`);
    } else if (typeof value === "object") {
      lines.push(`${indent}${key}:`);
      lines.push(toYaml(value as Record<string, unknown>, indent + "  "));
    } else {
      lines.push(`${indent}${key}: ${JSON.stringify(value)}`);
    }
  }
  return lines.join("\n");
}

/** Build a full markdown document string (frontmatter block + body). */
export function doc(frontmatter: Record<string, unknown>, body = ""): string {
  return `---\n${toYaml(frontmatter)}\n---\n\n${body}\n`;
}

/** The configuration of the engine's workspace preset, parsed fresh on each call. */
export function presetConfig(): WikiphantConfig {
  return JSON.parse(readFileSync(join(presetDir(), "wikiphant.config.json"), "utf-8")) as WikiphantConfig;
}

/** Body-template contracts, read from the preset — a TempWorkspace writes the preset's
 *  configuration, so these are the templates its engine enforces. */
const TEMPLATE_CONTRACTS = templateContracts(presetConfig());

/**
 * Append any required H2 section the body does not already carry.
 *
 * A fixture stands in for a REAL document, and a real document carries the sections
 * its doc type requires. Without this, every fixture written with a stub body (or no
 * body) trips `validate`'s template-conformance warning, and dozens of tests asserting
 * "clean workspace" would be asserting against a document that is not in fact clean.
 * Pass `conform: false` to write a deliberately non-conforming fixture.
 */
function conformBody(body: string, docType: unknown): string {
  const contract = typeof docType === "string" ? TEMPLATE_CONTRACTS[docType] : undefined;
  if (!contract) return body;
  const present = new Set(
    [...body.matchAll(/^##\s+(.+)$/gm)].map(m => m[1].replace(/[*_`]/g, "").trim().toLowerCase()),
  );
  const missing = contract.required.filter(s => !present.has(s.toLowerCase()));
  if (!missing.length) return body;
  const added = missing.map(s => `## ${s}\n\nFixture content.`).join("\n\n");
  return body ? `${body}\n\n${added}` : added;
}

export class TempWorkspace {
  readonly root: string;
  readonly sourceRoot: string;
  readonly wikiRoot: string;
  /** The engine over this workspace. Replaced by `reloadConfig()`, never mutated. */
  engine: Engine;

  constructor() {
    // realpathSync normalizes the macOS /var → /private/var symlink so the paths the
    // engine reports and the paths the fixture computes share one prefix.
    this.root = realpathSync(mkdtempSync(join(tmpdir(), "mcp-ws-")));
    this.sourceRoot = join(this.root, "source", "initiatives");
    this.wikiRoot = join(this.root, "wiki");

    mkdirSync(this.sourceRoot, { recursive: true });
    mkdirSync(join(this.root, "source", "reports"), { recursive: true });
    mkdirSync(this.wikiRoot, { recursive: true });
    // The wiki is an OKF v0.3 bundle: its root index.md declares the version.
    writeFileSync(join(this.wikiRoot, "index.md"), '---\nokf_version: "0.3"\n---\n');
    // The preset's configuration, whose roots are relative to the workspace root.
    writeFileSync(join(this.root, "wikiphant.config.json"), JSON.stringify(presetConfig(), null, 2));

    this.engine = createEngineFromDir(this.root);
  }

  /** Drop every cache on the engine so the next call re-reads the fixture from disk. */
  reset(): void {
    this.engine.invalidate();
  }

  /**
   * Rebuild the engine from the workspace's current wikiphant.config.json. An engine
   * snapshots its config at creation, so a test that rewrites the file calls this,
   * not `reset()`. Any engine reference taken before this call is stale.
   */
  reloadConfig(): Engine {
    this.engine = createEngineFromDir(this.root);
    return this.engine;
  }

  /** Create an initiative directory + initiative.json manifest. Returns its abs path. */
  addInitiative(slug: string, spec: InitiativeSpec = {}): string {
    const dir = join(this.sourceRoot, slug);
    for (const sub of ["decisions", "questions", "evidence", "context", "plan"]) {
      mkdirSync(join(dir, sub), { recursive: true });
    }
    const manifest: Record<string, unknown> = {
      prefix: spec.prefix ?? "PROJ",
      domain: spec.domain ?? "Work the test corpus governs.",
      tags: spec.tags ?? [],
      recommends: spec.recommends ?? [],
    };
    if (spec.name) manifest.name = spec.name;
    if (spec.hooks) manifest.hooks = spec.hooks;
    writeFileSync(join(dir, "initiative.json"), JSON.stringify(manifest, null, 2));
    this.reset();
    return dir;
  }

  /** Write a source document. `relPath` is relative to the source root (source/initiatives/).
   *  The body is topped up to carry its doc type's required sections; pass
   *  `{ conform: false }` to write a deliberately non-conforming fixture. */
  writeSource(
    relPath: string,
    frontmatter: Record<string, unknown>,
    body = "",
    opts: { conform?: boolean } = {},
  ): string {
    const finalBody = opts.conform === false ? body : conformBody(body, frontmatter.doc_type);
    return this.writeRaw(join(this.sourceRoot, relPath), doc(frontmatter, finalBody));
  }

  /** Write a document under source/reports/. `name` is a filename. */
  writeReport(name: string, frontmatter: Record<string, unknown>, body = ""): string {
    return this.writeRaw(join(this.root, "source", "reports", name), doc(frontmatter, body));
  }

  /** Write a wiki page. `relPath` is relative to the wiki root. */
  writeWiki(relPath: string, frontmatter: Record<string, unknown>, body = ""): string {
    return this.writeRaw(join(this.wikiRoot, relPath), doc(frontmatter, body));
  }

  /** Write arbitrary content at an absolute path, creating parent dirs. */
  writeRaw(absPath: string, content: string): string {
    mkdirSync(dirname(absPath), { recursive: true });
    writeFileSync(absPath, content);
    return absPath;
  }

  /** Remove the temp dir. Call in afterAll/afterEach. */
  cleanup(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}

/**
 * Wiki-page frontmatter in OKF v0.3 shape from the shorthand the fixtures write: `category`
 * becomes `type`, `summary` becomes `description`, string `sources` become
 * `{ id, resource }` entries, and `last_updated` becomes `generated`. `initiative` and
 * `intent` go: a page's initiative is the folder that holds it, and OKF has no intent.
 * Keys already in the new shape pass through.
 */
export function okfPage(fm: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fm)) {
    if (k === "category") out.type = v;
    else if (k === "sources" && Array.isArray(v))
      out.sources = v.map(s => (typeof s === "string" ? { id: s, resource: `../source/${s}.md` } : s));
    else if (k === "last_updated") out.generated = { at: `${String(v)}T00:00:00Z`, by: "process:test" };
    else if (k === "summary") out.description = v;
    else if (k !== "last_operation" && k !== "initiative" && k !== "intent") out[k] = v;
  }
  return out;
}
