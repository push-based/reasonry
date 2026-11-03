---
name: maintain-source
description: "Maintain source documents: create ADRs/RFCs/EVIDs, transition or delete them, consolidate redundant or contradictory groups, process raw material, or review agent reports. Use when: recording decisions, changing document status, deleting a document created in error, shrinking an over-grown decision group, processing raw materials, or triaging agent reports. NOT FOR: auditing workspace health or finding broken references and stale citations (use lint-knowledge-base); scoping a decision, mapping what the corpus holds, or working a brief's axes into settled positions before the document is written (use research-topic); authoring long-form deliverables from the corpus (use author-output-document); wiki pages (use maintain-wiki)."
argument-hint: "Mode (create/transition/consolidate/intake/review-reports) + context (e.g. doc type, doc ID, decision-set path, source file, group scope)"
---

# Maintain Source

Orchestrates source document operations in `source/` — ADRs, RFCs, EVIDs, reports, and supporting docs (plan/, context/).

## Modes

Five modes in two tiers. Any of them can be asked for directly; the difference is that a pipeline
ends by driving operations, so entering at a pipeline runs an operation too.

### Operations — mutate documents

| Mode                | Triggers                                                                | What It Does                                                                 | Reference                                                           |
| ------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **create**          | "write ADR", "new RFC", "record decision", "capture evidence"           | Scaffold and write a new ADR, RFC, or EVID                                   | [mode-create.md](./references/modes/mode-create.md)                 |
| **transition**      | "accept ADR", "supersede", "archive", "resolve RFC", "block", "delete this doc", "created in error" | Move a document out of the state it is in — status change, partial supersession, RFC resolution, or removal | [mode-transition.md](./references/modes/mode-transition.md)         |
| **consolidate**     | "too many ADRs here", "these contradict", "shrink this group"           | Reduce a group to the survivors that each make a distinct decision           | [mode-consolidate.md](./references/modes/mode-consolidate.md)       |

### Pipelines — classify, get approval, then drive operations

| Mode               | Triggers                                                                | What It Does                                                                 | Drives                              | Reference                                                           |
| ------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------- |
| **intake**         | "process this transcript", "what should we do with this?", raw material | Extract artifacts from raw material, update supporting docs                  | create, transition                  | [mode-intake.md](./references/modes/mode-intake.md)                 |
| **review-reports** | "review reports", "triage reports", "resolve RPT-0001", "reject report" | Triage and resolve agent-created reports in `source/reports/`                 | create, transition                  | [mode-review-reports.md](./references/modes/mode-review-reports.md) |

Health checks are not here. `lint-knowledge-base` sweeps `source/`, `wiki/` and `output/` in one pass
and routes each finding back to the mode that fixes it — this skill is where those fixes land.

## Shared Rules (All Modes)

### Document Economy

Prefer improving the existing source graph over creating new files by default.

Before creating a new ADR/RFC/EVID, explicitly check whether the request is better handled as:

- updating an existing document,
- transitioning an existing document,
- superseding or absorbing an existing document,
- or capturing supporting evidence for an existing decision.

Creating a new document is the right choice only when it records a distinct decision, proposal, or evidence unit that does not already exist in materially similar form.

The table below applies after every mutation, including one that looks too small to matter.

| Rule                    | Detail                                                                                                                                                                                                                                                                              |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontmatter**         | `scaffold_document` writes it correctly. After any hand-edit, call `validate` with `target: "source"`.                                                                                                                                                                              |
| **Language**            | Paraphrase all stakeholder statements rather than quoting them. Attribute by role only where the role bears on a decision's authority, and never by name.                                                                                                                            |
| **Tagging**             | ADRs/RFCs/EVIDs: each initiative declares its own tag vocabulary in its `initiative.json` (`tags` field). Use only tags from the target initiative's vocabulary; pass via the `tags` param. Read the manifest — do not hardcode from memory.                                          |
| **Links**               | `links` is one flat, untyped list of IDs — a nested map is a schema error. Supersession, refinement, and RFC resolution go in the top-level `succeeded_by` / `refined_by` / `resolves` fields, each authored on one document only. The target carries no reverse field; the relation stays on the document that asserts it. |
| **Duplicate control**   | New documents must pass a duplicate / overlap preflight: call `search` with the proposed title/concept, then `list_documents` with relevant tags. If an existing document already captures the decision, proposal, or evidence, prefer update / transition / supersede over create.   |
| **Evidence gate**       | If an ADR/RFC relies on measurements, PoC validation, audit findings, scoring, or benchmark data beyond a short paragraph, create or link an EVID instead of inlining weak evidence.                                                                                                |
| **Changelog**           | Auto-appended by `transition_status` for status changes. For create, and for the removal path, append an entry to the initiative's `changelog.md` by hand.                                                                                                                                            |
| **Xref integrity**      | Call `validate` with `target: "xrefs"`.                                                                                                                                                                                                                                             |
| **Graph sync**          | After any mutation, call `rebuild_graph` to update the knowledge graph. MCP mutation tools invalidate document/search caches automatically, but `graph.json` requires explicit rebuild.                                                                    |

## Procedure

1. **Classify mode** from the user's request. If ambiguous, ask.
2. **Read** the mode reference file linked above.
3. **Execute** mode procedure, applying shared rules above.

Each mode file closes with a `Returns` block naming what the caller receives.

## Cadence & Wiki Follow-Up

| Frequency                   | Action        | Mode         |
| --------------------------- | ------------- | ------------ |
| When a decision is made     | Record it     | `create`     |
| When status changes         | Transition it | `transition` |
| When raw material arrives   | Process it    | `intake`     |
| When lint reports redundancy or contradiction | Reduce the group | `consolidate` |
| Weekly / after bulk changes | Health check | `lint-knowledge-base` (separate skill) |

`maintain-wiki` does not auto-trigger. After create/intake invoke its `ingest` mode; after a transition, `refresh` on the affected pages.

## Reference Layout

Three groups. A mode file names the ones it needs; nothing here is read up front.

| Group | Holds | Read it when |
| --- | --- | --- |
| `references/modes/` | one file per mode | running that mode |
| `references/body-guides/` | one per document class — `{adr,rfc,evid}-mode.md`, `supporting-docs.md` — over the shared prose `register.md` | writing a document body |
| `references/lifecycle/` | `status-transitions.md`, `challenge-gate.md`, `reference-hygiene.md` | moving, retiring, or accepting a document |

`lifecycle/` holds the three facts every operation shares. `status-transitions.md` owns which moves are
legal and how a document retires; `reference-hygiene.md` owns what happens to the references pointing at
it; `challenge-gate.md` owns what must be true before an ADR binds. A mode file points at these rather
than restating them.

Each group is named for what its files **are**, not for the mode that calls them — `supporting-docs.md`
governs a document class rather than a pipeline, so it sits with the other body guides rather than under
`intake`, which is merely the mode that usually reaches it.

Nothing here is read by a sub-agent. Agents run in isolated context and are dispatched by name, so they
carry what they need; an agent reaching into this tree would couple itself to a layout it cannot see
change. Where a criterion is an agent's to apply, it lives in that agent's definition and this skill
does not hold a second copy — see `intake` Step 1.

## Schema Reference

- Frontmatter contract: `packages/core/src/features/validate/*-schema.ts` — the Zod schemas, enforced by `validate`.
  Beware the near-twin: `schema.ts` (no `s`) holds only constants — doc types, status folders, ID
  patterns, report enums. Schemas in `schemas.ts`; constants in `schema.ts`
- Template contract: `docs-mcp.config.json` → `templates.<type>` — required and optional sections, aliases, `maxLines`, `summaryMaxSentences`, `noQuestionsIn`. `scaffold_document` projects `required` into the body it writes, so the shape is declared once and the tool cannot emit a document that `validate` then warns on
- Decision set: authored by `research-topic` Phase 7 from `research-topic/assets/decision-set-template.md`. A create-mode input, never a document of record
- Sub-agents: this skill dispatches `document-self-consistency-reader` (create, challenge gate), `raw-intake-triager` (intake), and `corpus-contradiction-auditor` and `corpus-redundancy-scanner` (consolidate)

## Reports

Reports live flat in `source/reports/`. `ReportFrontmatterSchema` is in `packages/core/src/features/validate/report-schema.ts`;
the report enums it draws on (`REPORT_TYPES`, `REPORT_STATUSES`, `REPORT_SEVERITIES`,
`RESOLUTION_ACTIONS`) are in `packages/core/src/kernel/doc/constants.ts`. `report_issue` creates one — body included
— and `mode-review-reports` triages it.
