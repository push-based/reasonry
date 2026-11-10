# Document fields

This page lists the frontmatter fields and the body sections of each kind of document, as the
engine's validation reads them. The section lists are the ones in the engine's preset. Your
workspace's lists are in its `docs-mcp.config.json` file: see
[Customize a workspace](../how-to/customize-a-workspace.md).

The agent writes these fields through the engine's tools. Use this page when you read a document,
review a change, or edit a file by hand.

## Source documents

Every document in an initiative carries the following frontmatter. A decision looks like this:

```yaml
---
doc_type: adr
id: ADR-TT-0001
title: "Review every pull request within 1 working day"
summary: "Every pull request gets a first review within 1 working day."
status: accepted
initiative: "team-tooling"
owners: ["platform-team"]
reviewers: ["platform-team"]
date: 2026-01-19
tags: ["topic/review", "kind/decision"]
links: ["EVID-TT-0001"]
---
```

The following table lists the fields:

| Field | Required | What it holds |
| --- | --- | --- |
| `doc_type` | Yes | The type's name in the configuration, such as `adr`, `rfc`, or `evidence` |
| `id` | Yes | The document's ID. For decisions, open questions, and evidence, it has the form `START-PREFIX-NNNN` with the initiative's prefix |
| `title` | Yes | The document's title |
| `status` | Yes | One of the statuses of the document's type |
| `initiative` | Yes | The folder name of the document's initiative |
| `date` | Yes | The day of the last status change, as `YYYY-MM-DD`. An edit doesn't change it: git records edits |
| `summary` | No | 1 to 3 sentences on what the document decides, asks, or finds. Search results and document lists show it |
| `tags` | No | Tags from the initiative's tag list. A tag outside the list is an error |
| `owners` | No | The teams that own the document. Team names, never a person |
| `reviewers` | No | The teams that the document binds or that approve it |
| `links` | No | A plain list of related document IDs, the evidence behind a decision included |
| `succeeded_by` | No | On a superseded document, the IDs of its successors |
| `resolves` | No | On a decision, the IDs of the open questions that it answers |
| `refined_by` | No | The IDs of the documents that refine this one |
| `waits_on` | No | On a live decision, the outside condition that it waits on |
| `aliases` | No | Other search terms for the document. Search indexes them with the body |
| `attachments` | No | Files and URLs that travel with the document, for an initiative's hook to read |
| `provenance` | No | For a document that moved from another initiative: its earlier ID and initiative, the date, and the reason |

The validation reports these conditions as warnings:

- A decision, an open question, or a piece of evidence has no `tags` field.
- A document has no `links` field. An empty list is fine.
- A decision, an open question, or a piece of evidence that left its first status has no `owners`
  or no `reviewers`.
- A field that the initiative's manifest recommends is missing.
- A field isn't in the preceding table.
- `waits_on` is on a document that isn't a live decision.

A superseded document needs a `succeeded_by` field, or a banner in its body that gives the reason.
Without one of them, the validation reports an error.

## Body sections

The body starts with a first-level heading that holds the ID and the title. Second-level headings
follow, from the type's template. The following table lists the sections of the preset:

| Type | Required sections | Optional sections |
| --- | --- | --- |
| Decision (`adr`) | Context, Decision, Consequences, Alternatives Considered | Open Questions, Links, Challenge |
| Open question (`rfc`) | Summary, Problem Statement, Goals, Non-Goals, Proposal, Tradeoffs, Rollout Plan, Risks, Open Questions | Alternatives Considered, Links, Rejection rationale |
| Evidence (`evidence`) | What This Evidence Is, Links | How to Reproduce, Result, Interpretation, Techniques, When it applies & caveats, Source & Provenance |

The charter, context, and plan types have no template in the preset.

A departure from the template is a warning. The preset also warns when a decision or an open
question carries a heading outside its lists, when a document has more than 250 lines, when a
summary has more than 6 sentences, and when a Decision section contains a question.

The challenge gate writes its findings and your answers to the `## Challenge` section of a
decision. A superseded document starts its body with a banner that names the successor or the
reason.

## Reports

A report is a file in `source/reports/`. The `report_issue` tool creates it, and the
`transition_status` tool closes it. The following table lists its fields:

| Field | Required | What it holds |
| --- | --- | --- |
| `doc_type` | Yes | `report` |
| `id` | Yes | `RPT-NNNN` |
| `title` | Yes | The report's title |
| `report_type` | Yes | `drift`, `contradiction`, or `missing-evidence` |
| `status` | Yes | `open` or `resolved` in the preset |
| `date` | Yes | The day of the last status change |
| `reporter` | Yes | Who filed the report, such as the name of a consumer's agent |
| `initiative` | Yes | The initiative that the report concerns |
| `related_sources` | Yes | The IDs of the documents that the report concerns. At least one, and each must exist |
| `severity` | No | `low`, `medium`, or `high`. A person sets it during a review pass |
| `resolution` | For a resolved report | Who resolved it, the date, the action, the documents that changed, and a note |

The action of a resolution is one of `source-updated`, `wiki-refreshed`, `evidence-added`, and
`no-action-needed`. A declined report is resolved with `no-action-needed` and the reason in the
note. A report has no `links` field.

## Wiki pages

A wiki page is an Open Knowledge Format concept. The `maintain-knowledge` skill writes these
fields:

| Field | Required | What it holds |
| --- | --- | --- |
| `type` | Yes | A page type from the configuration, such as `rule` or `guide` |
| `title` | Yes | The page's name for a reader |
| `summary` | Yes | 1 or 2 sentences on what the page covers. Agents choose pages by it |
| `initiative` | Yes | The folder name of the page's initiative |
| `intent` | No | What a reader does with the page. The validation warns when it differs from the type's intent |
| `sources` | Yes | The documents that the page rests on, each with its `id` and its `resource`, the file's path from the wiki's root |
| `generated` | Yes | When the page was generated, as a date and time with an offset in `at`, and by whom in `by` |

The validation compares `generated.at` with each source's last change to find stale pages.
