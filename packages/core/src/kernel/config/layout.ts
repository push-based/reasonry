/**
 * Workspace layout conventions: the fixed names and the pure path helpers that turn a
 * source root and an initiative slug into files. Nothing here reads the config or the
 * process; every function takes the root it works under.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Subdirectory containing context documents (charter, glossary, etc.) */
export const CONTEXT_DIR = "context";

/** Filename for initiative charters */
export const CHARTER_FILE = "charter.md";

/** Filename for the per-initiative machine-config manifest */
export const INITIATIVE_CONFIG_FILE = "initiative.json";

/** Filename for initiative changelogs */
export const CHANGELOG_FILE = "changelog.md";

/** Subdirectory for raw evidence (typically excluded from scans) */
export const RAW_EVIDENCE_DIR = "evidence/raw";

/** Directory for agent-created report documents (sibling to initiatives) */
export const REPORTS_DIR = "source/reports";

/** The graph artifact, at the workspace root. */
export const GRAPH_FILE = "graph.json";

/**
 * Initiative directory names under a source root, sorted by code unit; [] when the root
 * is missing. A folder is an initiative exactly when it holds initiative.json. Sorted
 * because readdir order is a property of the filesystem, and every scan (and so every
 * node and edge order in graph.json) starts from this list.
 */
export function listInitiativeSlugs(sourceRoot: string): string[] {
  return listSourceFolders(sourceRoot).filter(name => existsSync(join(sourceRoot, name, INITIATIVE_CONFIG_FILE)));
}

/** Every visible folder under a source root, initiative or not, sorted by code unit. */
export function listSourceFolders(sourceRoot: string): string[] {
  try {
    return readdirSync(sourceRoot, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith("."))
      .map(d => d.name)
      .sort();
  } catch {
    return [];
  }
}

/** Reports live at source/reports/, a sibling of source/initiatives/. */
export function reportsDir(sourceRoot: string): string {
  return join(sourceRoot, "..", "reports");
}

export function initiativeDir(sourceRoot: string, slug: string): string {
  return join(sourceRoot, slug);
}

export function charterFile(sourceRoot: string, slug: string): string {
  return join(sourceRoot, slug, CONTEXT_DIR, CHARTER_FILE);
}

export function changelogFile(sourceRoot: string, slug: string): string {
  return join(sourceRoot, slug, CHANGELOG_FILE);
}

/**
 * Read the adr_prefix field from an initiative's charter, or null. Only recovery reads it:
 * before version 1 a charter could carry the prefix, and recovery rebuilds a manifest from
 * what the folder still holds.
 */
export function readCharterAdrPrefix(sourceRoot: string, slug: string): string | null {
  try {
    const content = readFileSync(charterFile(sourceRoot, slug), "utf-8");
    const match = content.match(/^adr_prefix:\s*["']?([^"'\n]+)/m);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}
