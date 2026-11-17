/**
 * Reading the type blocks of a configuration: names, folders, statuses, liveness, and
 * templates. The configuration is the only source of these; nothing here has a default.
 */
import type { WikiphantConfig, TemplateContract, TypeBlock } from "./schema.js";

type WithTypes = Pick<WikiphantConfig, "types">;

export function typeNames(config: WithTypes): string[] {
  return Object.keys(config.types);
}

export function typeBlock(config: WithTypes, type: string): TypeBlock | undefined {
  return Object.hasOwn(config.types, type) ? config.types[type] : undefined;
}

/** The statuses a type's documents can hold, in configuration order. */
export function statusNames(config: WithTypes, type: string): string[] {
  return typeBlock(config, type)?.statuses.map(s => s.name) ?? [];
}

/** The status a new document of the type starts in. */
export function initialStatus(config: WithTypes, type: string): string | undefined {
  return typeBlock(config, type)?.statuses[0]?.name;
}

/** Whether a status is live for a type. An unknown type or status counts as live. */
export function isLive(config: WithTypes, type: string, status: string): boolean {
  return typeBlock(config, type)?.statuses.find(s => s.name === status)?.live ?? true;
}

/**
 * The status groups the graph reads, from the decision and question blocks: work in
 * progress is a decision or question in its initial status, a gate is a decision in its initial
 * status, a settled decision is a decision in a live later status, and a retired decision is a
 * decision in a status that isn't live.
 */
export interface GraphStatuses {
  inProgress: Set<string>;
  gating: Set<string>;
  settled: Set<string>;
  retired: Set<string>;
}

export function graphStatuses(config: WithTypes): GraphStatuses {
  const decision = typeBlock(config, "decision")?.statuses ?? [];
  const starts = [decision[0]?.name, initialStatus(config, "question")].filter((s): s is string => Boolean(s));
  return {
    inProgress: new Set(starts),
    gating: new Set(decision.slice(0, 1).map(s => s.name)),
    settled: new Set(
      decision
        .slice(1)
        .filter(s => s.live)
        .map(s => s.name),
    ),
    retired: new Set(decision.filter(s => !s.live).map(s => s.name)),
  };
}

/** Every status some type declares, in first-seen order. */
export function allStatusNames(config: WithTypes): string[] {
  return [...new Set(Object.values(config.types).flatMap(b => b.statuses.map(s => s.name)))];
}

/** The folder inside an initiative that holds a type's documents, if it has one. */
export function typeFolder(config: WithTypes, type: string): string | undefined {
  return typeBlock(config, type)?.folder;
}

/** Body-template contracts by type, for the types that declare one. */
export function templateContracts(config: WithTypes): Record<string, TemplateContract> {
  return Object.fromEntries(
    Object.entries(config.types).flatMap(([name, b]) => (b.template ? [[name, b.template]] : [])),
  );
}

/** The roles whose documents the default scans cover: decisions, questions, evidence. */
const SCANNED_ROLES = ["decision", "question", "evidence"];

/** Folders inside an initiative that hold role documents, in role order, without repeats. */
export function roleFolders(config: WithTypes): string[] {
  return [...new Set(SCANNED_ROLES.map(t => typeFolder(config, t)).filter((f): f is string => Boolean(f)))];
}

/** Folders inside an initiative that hold the workspace's other types (charter, context, plan). */
export function otherTypeFolders(config: WithTypes): string[] {
  const roles = new Set(roleFolders(config));
  return [
    ...new Set(
      Object.entries(config.types)
        .filter(([name, b]) => !SCANNED_ROLES.includes(name) && b.folder && !roles.has(b.folder))
        .map(([, b]) => b.folder as string),
    ),
  ];
}

/** Every folder inside an initiative that a type declares. */
export function allTypeFolders(config: WithTypes): string[] {
  return [...roleFolders(config), ...otherTypeFolders(config)];
}

/**
 * Types whose IDs repeat across initiatives (a fixed CHARTER, a named PLAN-ROADMAP), so the
 * document store namespaces them as `<initiative>/<id>`.
 */
export function namespacedTypes(config: WithTypes): Set<string> {
  return new Set(
    Object.entries(config.types)
      .filter(([, b]) => b.id.form !== "numbered")
      .map(([n]) => n),
  );
}
