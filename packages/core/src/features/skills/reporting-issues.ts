import type { Skill } from "./types.js";
import { SOURCING_RULES } from "./shared.js";
import { initialStatusOf, settledStatuses } from "./render.js";

export const reportingIssues: Skill = {
  name: "reporting-issues",
  description:
    "When and how to file a report with report_issue: choosing drift vs contradiction vs missing-evidence, what makes a good report, and what not to report.",
  keywords: [
    "report",
    "report_issue",
    "drift",
    "contradiction",
    "missing evidence",
    "feedback",
    "wrong",
    "out of date",
    "mismatch",
    "conflict",
  ],
  body: config => `# Skill: Reporting issues with source documents

When you find that the governed record is wrong, conflicting, or unsupported,
you can push feedback back to the documentation workspace with \`report_issue\`.
Reports land in \`source/reports/\` for human triage. Use this deliberately — a
report is a signal to the documentation owners, not a scratchpad.

## Pick the right type

| Type | Use when | Example |
| --- | --- | --- |
| \`drift\` | Canonical knowledge no longer matches code or runtime reality. | A decision specifies one configuration value, but the running code uses another. |
| \`contradiction\` | Two governed source documents conflict with each other. | Two settled decisions assign ownership of the same component to different teams. |
| \`missing-evidence\` | A decision makes a claim with no backing evidence. | A decision asserts a performance win but links no evidence document and none exists. |

If you are unsure between \`drift\` and \`contradiction\`: drift is doc-vs-world,
contradiction is doc-vs-doc.

## What a good report contains

\`report_issue\` takes:

- **\`type\`** — one of the three above.
- **\`related_sources\`** — at least one document ID, and **every ID must resolve**
  to a real document. Confirm IDs with \`read_document\` before filing. For a
  contradiction, list all the documents involved.
- **\`description\`** — state it as **expected vs. found**. Be specific: name the
  exact claim, where it lives, and what reality (or the other doc) says instead.
- **\`context\`** (optional but valuable) — a code snippet, file path, runtime
  observation, or the conflicting passage. This is what makes a report
  actionable.
- **\`reporter\`** (optional) — your agent identity (e.g. \`agent/consumer-repo\`)
  so owners can attribute and triage the report by source.

Reports are **dry-run by default**. Pass \`execute: true\` only when you have
verified the issue and want the report file created.

## Before you file — verify

Most bad reports come from misreading the corpus. Run the checks from the
\`corpus-navigation\` skill first:

- Are you reading the **current** document, not a retired one?
- Did you follow \`succeeded_by\` to the end of the chain, to the document that governs?
- Is the document you object to settled (${settledStatuses(config, "decision")}), or a decision in
  ${initialStatusOf(config, "decision")} that was never binding?

## Do not report

- Your own incomplete reading or a tool result you did not follow through.
- A decision in ${initialStatusOf(config, "decision")}, or a retired document, treated as if it were binding.
- Style, wording, or formatting preferences.
- Things you can confirm are already correct once you read the current version.

## What you do not do

You file the observation. You do **not** set \`severity\`, write the \`resolution\`,
or change document status — humans triage and resolve reports. Keep your report
to a clear, verifiable observation and let the owners take it from there.

${SOURCING_RULES}`,
};
