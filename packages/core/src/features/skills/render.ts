/**
 * The parts of a skill body that come from the workspace configuration: the document
 * types with their IDs and folders, and what each status means for trust.
 */
import type { SkillConfig } from "./types.js";

const ROLE_NOTES: Record<string, string> = {
  decision: "A decision",
  question: "An open question",
  evidence: "Proof: a measurement, test, or analysis",
  report: "An agent-filed issue about source documents",
};

/** A type without a folder (reports) lives outside initiatives, so its IDs carry no prefix. */
function idForm(start: string, form: string, inInitiative: boolean): string {
  if (form === "numbered" && !inInitiative) return `\`${start}-NNNN\`, such as \`${start}-0001\``;
  if (form === "numbered") return `\`${start}-<PREFIX>-NNNN\`, such as \`${start}-VT-0001\``;
  if (form === "fixed") return `\`${start}\`, one per initiative`;
  return `\`${start}-<NAME>\`, such as \`${start}-ROADMAP\``;
}

/** A table of the document types: name, what it is, ID form, and folder. */
export function typesTable(config: SkillConfig): string {
  const rows = Object.entries(config.types).map(([name, b]) => {
    const what = ROLE_NOTES[name] ?? b.label;
    const folder = b.folder ? `\`${b.folder}/\`` : "`source/reports/`";
    return `| \`${name}\` | ${what} | ${idForm(b.id.start, b.id.form, b.folder !== undefined)} | ${folder} |`;
  });
  return ["| Type | What it is | ID | Folder |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

/** How far to trust a document in each status, per type. */
export function trustTable(config: SkillConfig): string {
  const rows = Object.entries(config.types).flatMap(([name, b]) =>
    b.statuses.map((s, i) => {
      let reading: string;
      if (!s.live && name === "question")
        reading = "Closed. A decision that names it in `resolves` answered it, or it was dropped.";
      else if (!s.live && name === "report") reading = "Closed: the maintainers acted on it or declined it.";
      else if (!s.live)
        reading = "History. Don't apply it; follow `succeeded_by`, or read the banner for why it was retired.";
      else if (i === 0 && name === "decision")
        reading = "A proposed answer, not yet binding. Note it; don't treat it as settled.";
      else if (i === 0 && (name === "question" || name === "report")) reading = "Open: nobody has answered it yet.";
      else reading = "Current. Act on it.";
      return `| \`${name}\` | \`${s.name}\` | ${s.live ? "yes" : "no"} | ${reading} |`;
    }),
  );
  return ["| Type | Status | Live | Read it as |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

/** The live statuses of a type after its initial one: the settled ones, such as `accepted`. */
export function settledStatuses(config: SkillConfig, type: string): string {
  const names = (config.types[type]?.statuses ?? [])
    .slice(1)
    .filter(s => s.live)
    .map(s => `\`${s.name}\``);
  return names.join(" or ") || "a live status";
}

/** The initial status of a type, such as `draft`. */
export function initialStatusOf(config: SkillConfig, type: string): string {
  const name = config.types[type]?.statuses[0]?.name;
  return name ? `\`${name}\`` : "its initial status";
}
