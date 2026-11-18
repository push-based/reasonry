/**
 * Step `status-sets`: narrow each built-in type to its own statuses
 * and move every document onto them.
 *
 * | Type | Statuses (live first) | Old status → new |
 * | --- | --- | --- |
 * | adr | draft, accepted, rejected, superseded | proposed → draft; blocked → accepted (asks); archived → superseded |
 * | rfc | open, resolved, rejected | draft → open |
 * | evidence | active, superseded | draft, documented → active; archived → superseded |
 * | report | open, resolved | rejected → resolved, action no-action-needed, reason in note |
 * | charter, context, plan | active, superseded | draft, documented → active; archived → superseded |
 *
 * A document that becomes superseded with no `succeeded_by` asks for the reason, which goes
 * into a banner after the frontmatter, dated with the document's `date`. A former `blocked`
 * ADR asks for confirmation: answer `accept` once its body states the condition it waits
 * on, or `draft` to keep it unsettled. Any other status a type no longer has asks for the
 * status to use. Answers are keyed by document ID.
 */
import { posix } from "node:path";
import type { MigrationFiles } from "../files.js";
import type { MigrationStep, StepContext } from "../run.js";

const CONFIG = "wikiphant.config.json";
type Json = Record<string, unknown>;
type Status = { name: string; live: boolean };

const LEGACY = [
  "draft",
  "proposed",
  "accepted",
  "rejected",
  "superseded",
  "blocked",
  "archived",
  "open",
  "resolved",
  "documented",
  "active",
];
const LEGACY_REPORT = ["open", "resolved", "rejected"];

const SETS: Record<string, Status[]> = {
  adr: [
    { name: "draft", live: true },
    { name: "accepted", live: true },
    { name: "rejected", live: false },
    { name: "superseded", live: false },
  ],
  rfc: [
    { name: "open", live: true },
    { name: "resolved", live: false },
    { name: "rejected", live: false },
  ],
  evidence: [
    { name: "active", live: true },
    { name: "superseded", live: false },
  ],
  report: [
    { name: "open", live: true },
    { name: "resolved", live: false },
  ],
};
for (const t of ["charter", "context", "plan"]) SETS[t] = SETS.evidence;

const RENAMES: Record<string, Record<string, string>> = {
  adr: { proposed: "draft", archived: "superseded" },
  rfc: { draft: "open" },
  evidence: { draft: "active", documented: "active", archived: "superseded" },
  charter: { draft: "active", documented: "active", archived: "superseded" },
  context: { draft: "active", documented: "active", archived: "superseded" },
  plan: { draft: "active", documented: "active", archived: "superseded" },
};

/** The names step plain-type-names gave the decision and question types. */
const CURRENT_NAME: Record<string, string> = { adr: "decision", rfc: "question" };

const sameNames = (statuses: Status[], names: string[]) =>
  statuses.length === names.length && statuses.every((s, i) => s.name === names[i]);

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;
const field = (fm: string, key: string) => new RegExp(`^${key}:\\s*["']?([^"'\\n]*?)["']?\\s*$`, "m").exec(fm)?.[1];

export const statusSets: MigrationStep = {
  id: "status-sets",
  title: "Give each built-in type its own statuses and move documents onto them",
  run(files, ctx) {
    const text = files.read(CONFIG);
    if (text === null) return;
    const config = JSON.parse(text) as { roots?: { source?: string }; types?: Record<string, Json> };
    if (!config.types || !config.roots?.source) return;

    const changedTypes: string[] = [];
    for (const [name, set] of Object.entries(SETS)) {
      const block = config.types[name];
      if (!block) continue;
      const statuses = block.statuses as Status[];
      if (sameNames(statuses, name === "report" ? LEGACY_REPORT : LEGACY)) {
        block.statuses = set;
        changedTypes.push(name);
      }
    }
    if (changedTypes.length) {
      files.write(CONFIG, `${JSON.stringify(config, null, 2)}\n`, `new status sets for ${changedTypes.join(", ")}`);
    }

    // A document can still carry an earlier type name in a workspace whose configuration
    // step plain-type-names already renamed: read the block under its current name.
    const block = (type: string) => config.types?.[type] ?? config.types?.[CURRENT_NAME[type]];
    const allowed = (type: string) => ((block(type)?.statuses as Status[] | undefined) ?? []).map(s => s.name);
    // Reports live in <source>/../reports, beside the initiatives.
    const roots = [config.roots.source, posix.normalize(`${config.roots.source}/../reports`)];
    for (const root of roots) {
      for (const path of files.list(root)) {
        if (path.endsWith(".md")) migrateDocument(files, ctx, path, allowed);
      }
    }
  },
};

function migrateDocument(
  files: MigrationFiles,
  ctx: StepContext,
  path: string,
  allowed: (type: string) => string[],
): void {
  const content = files.read(path);
  const match = content && FRONTMATTER.exec(content);
  if (!content || !match) return;
  const fm = match[1];
  const type = field(fm, "doc_type");
  const id = field(fm, "id") ?? path;
  const from = field(fm, "status");
  if (!type || !from) return;
  const statuses = allowed(type);
  if (!statuses.length || statuses.includes(from)) return;

  let to = RENAMES[type]?.[from];
  if (type === "adr" && from === "blocked") {
    const answer = ctx.answer(id);
    if (answer !== "accept" && answer !== "draft") {
      ctx.ask(
        id,
        `${id} was blocked. A decision that waits on a condition is accepted, with the condition in its body. ` +
          `Answer "accept" once the body states the condition, or "draft" to keep the decision unsettled.`,
      );
      return;
    }
    to = answer === "accept" ? "accepted" : "draft";
  }
  if (type === "report" && from === "rejected") {
    files.write(path, rejectedReport(content, fm, match[0].length), `status rejected → resolved (no-action-needed)`);
    return;
  }
  if (!to) {
    const answer = ctx.answer(id);
    if (!answer || !statuses.includes(answer)) {
      ctx.ask(
        id,
        `${id} (${type}) has the status "${from}", which the type no longer has. Answer with one of: ${statuses.join(", ")}.`,
      );
      return;
    }
    to = answer;
  }

  let next = content.replace(/^status:.*$/m, `status: ${to}`);
  if (to === "superseded" && !/^succeeded_by:\s*\[\s*["']?\S/m.test(fm) && !/^succeeded_by:\s*\n\s+-/m.test(fm)) {
    const reason = ctx.answer(id);
    if (!reason) {
      ctx.ask(id, `${id} becomes superseded with no succeeded_by. Answer with the reason, for the banner in its body.`);
      return;
    }
    const date = field(fm, "date") ?? "";
    next = next.replace(FRONTMATTER, m => `${m}\n> ⚠️ **Superseded** on ${date}: ${reason}\n`);
  }
  files.write(path, next, `status ${from} → ${to}`);
}

/** Turn a `rejection` block into `resolution` with action no-action-needed. */
function rejectedReport(content: string, fm: string, fmLength: number): string {
  const lines = fm.split("\n");
  const start = lines.findIndex(l => /^rejection:\s*$/.test(l));
  const block: Record<string, string> = {};
  let end = start;
  if (start !== -1) {
    for (end = start + 1; end < lines.length && /^\s+\S/.test(lines[end]); end++) {
      const m = /^\s+(\w+):\s*["']?(.*?)["']?\s*$/.exec(lines[end]);
      if (m) block[m[1]] = m[2];
    }
  }
  const resolution = [
    "resolution:",
    `  resolved_by: ${JSON.stringify(block.rejected_by ?? "unknown")}`,
    `  resolved_date: ${JSON.stringify(block.rejected_date ?? field(fm, "date") ?? "")}`,
    "  action: no-action-needed",
    `  note: ${JSON.stringify(block.reason ?? "Declined.")}`,
  ];
  if (start !== -1) lines.splice(start, end - start, ...resolution);
  else lines.push(...resolution);
  const nextFm = lines.join("\n").replace(/^status:.*$/m, "status: resolved");
  return `---\n${nextFm}\n---\n${content.slice(fmLength)}`;
}
