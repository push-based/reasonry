---
name: sweep-corpus
description: "A regular care pass over the knowledge base, in one conversation: open decisions, open reports, contradictions and redundancy, gaps in the graph (evidence without a decision, missing links, links between initiatives), drift in conclusions, stale wiki pages, and candidates for agent artifacts. Each step can run alone or be skipped. Use for a weekly or monthly pass, after bulk changes, or for one step on request: triage open RFCs and draft ADRs, consolidate a redundant group, find evidence that converges without a decision, check what output/ cites, find what an agent should enforce. NOT FOR: writing or changing documents directly (maintain-source applies the results); wiki writing (maintain-knowledge applies those)."
argument-hint: "Optional: the steps to run, the initiatives, a topic, and the date of the previous pass"
---

# Sweep corpus

One pass over the corpus that finds what needs a person's decision and agrees it in one
conversation. This skill finds and proposes. `maintain-source` and `maintain-knowledge` apply what
the person approves.

## Scope

By default the pass runs all 7 steps over every initiative. The person can narrow it in one
phrase: "only open decisions", "just ai-craft", "skip the wiki". Say at the start which steps and
initiatives run, and at the end which were skipped, so a partial pass never reads as a full one.

## Before you start

1. Call `get_config`. Its type blocks give the statuses with the `live` flag, which every step
   filters on, and its answer lists the initiatives.
2. Call `query_graph` with `command: status`. If the graph is stale, call `rebuild_graph`.
3. Call `validate`. Several steps read its warnings, so run it once and keep the result.
4. Fix the **date of the previous pass**: ask the person, or take it from the request. Without one,
   use the last 30 days and say so.

## Steps

Steps that change a status run first. Within the conversation, each status change is one question
and everything else goes into one batch at the end
([conversation.md](../maintain-source/references/conversation.md)).

To run a brief, start a subagent with the brief's text and its inputs. Without subagents, follow the
brief yourself and keep its read-only limit. Briefs detect only: check each finding against the
documents before you take it to the person.

### 1. Open decisions

Run [brief-open-decision-triager.md](./references/brief-open-decision-triager.md) per initiative. It
proposes one outcome for each open RFC and each ADR in its first status, with a quote, an ID, and a
section for each proposed status change. It also checks `accepted` ADRs that wait on a condition
stated in their body.

Ask about each proposed status change on its own. Apply the answers with `maintain-source`
transition § Applying a triage outcome. `keep` changes nothing; report its reason and next step.

### 2. Open reports

Call `list_documents` with `doc_type: report` and `status: open`. For each report:

1. Read it, then read each document in its `related_sources` and check that each is still `live`.
   A report about a retired document might be stale already.
2. Set its severity if it has none: `high` when a `live` rule is broken or two `live` ADRs
   contradict each other, `medium` when drift has a workaround or evidence is weak, `low` for the
   rest. A severity on an open report marks it as read.
3. Propose: act on it (name the mode that does the work), decline it (`resolved` with
   `action: no-action-needed` and the reason), or keep it open with its severity.

Each close is one question. `maintain-source` transition closes the report.

### 3. Contradictions and redundancy

Find the groups: `query_graph` with `command: contradictions` for related documents with conflicting
statuses, and `command: clusters` for dense groups (act only on `trustworthy` partitions). Run
[brief-group-reader.md](./references/brief-group-reader.md) on each group with
`find: [contradictions, redundancy]`.

For each group with findings, propose a consolidation plan with one disposition per document:
`keep`, `update`, `merge-into <target>`, `supersede <successor>`, or `retire`. Each retirement is one
question. `maintain-source` transition § Applying a consolidation plan applies the plan.

This step runs on request for one topic as well: "these ADRs contradict", "too many decisions
here".

### 4. Gaps in the graph

Run [brief-graph-gaps.md](./references/brief-graph-gaps.md). It returns two kinds of gap:

- **A missing document.** A cluster with no governing document, found with `query_graph`
  `command: clusters` and `without_type`, such as evidence that converges with no `live` ADR. An
  `adr` candidate becomes an ADR in `draft`, an `rfc` candidate an RFC in `open`, and a `context` or
  `report` candidate a wiki page candidate for `maintain-knowledge`.
- **A missing link.** Two documents that should name each other in `links` and don't. With 2 or
  more initiatives in the pass, the brief also looks across initiatives.

Each draft ADR is one question, because it puts a proposed decision on the record. The other
candidates and all the links go into the batch. If the person wants to research a topic first,
`research-topic` takes it.

### 5. Drift in conclusions

Two halves:

- **Mechanical, no brief.** Search `output/` for `_Source: <ID>` citations, and resolve each ID with
  `read_document`. A citation of a document that isn't `live`, or of an ID that doesn't resolve, is
  a finding. Add the `validate` warnings about `links` that point at retired documents. Report each
  finding with its file, the cited ID, and its status.
- **Claims.** List the EVIDs that became `superseded` since the previous pass: `list_documents` with
  `doc_type: evidence` and `status: superseded`, filtered by `date`. Run
  [brief-corpus-claim-auditor.md](./references/brief-corpus-claim-auditor.md) on the key figures of
  each. It returns every place in `source/` and `output/` that still asserts the old figure.

Fixes go into the batch, each with the mode that applies it.

### 6. Stale wiki pages

Take the `wiki_page_stale` and `wiki_source_drift` warnings from `validate`. List each page with the
sources that changed. The batch proposes `maintain-knowledge` refresh for the pages the person
keeps.

### 7. Artifact candidates

Run [brief-artifact-candidates.md](./references/brief-artifact-candidates.md) per initiative, with the
person's existing artifacts if they name them. It proposes a kind (rule, skill, subagent, or hook),
the wording, and the sources with their trust level. The person writes each artifact with their
own tool; the batch only records which candidates they want.

This step runs on request for one initiative as well.

## The conversation

1. One question at a time, in step order: triage outcomes, report closes, retirements, draft ADRs.
2. One batch with every other action, numbered, each with its step, its reason, its sources, and
   the skill and mode that applies it.
3. Apply the answers through `maintain-source` and `maintain-knowledge`, then run `rebuild_graph` and
   `validate`.

## Returns

The result goes to the chat. If the person wants a record, save it in `output/documents/`.

| Field | Value |
| --- | --- |
| Scope | Steps and initiatives run, and those skipped |
| Decisions | Each question, its answer, and what was applied |
| Batch | Lines approved, struck, and changed |
| Not checked | Every step or check that couldn't run, and why |
| Validation | The final `validate` result |
