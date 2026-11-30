---
name: sweep-corpus
description: "A regular care pass over the knowledge base, in one conversation: open decisions, open reports, contradictions and redundancy, gaps in the graph (evidence without a decision, missing links, links between initiatives), drift in conclusions, stale wiki pages, and candidates for agent artifacts. Each step can run alone or be skipped. Use for a weekly or monthly pass, after bulk changes, or for one step on request: triage open questions and draft decisions, consolidate a redundant group, find evidence that converges without a decision, check what output/ cites, find what an agent should enforce. NOT FOR: writing or changing documents directly (maintain-source applies the results); wiki writing (maintain-knowledge applies those)."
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
   filters on, and its answer lists the initiatives. A document is *provisional* when it's a
   decision or an open question in its type's first status; any other `live` document binds
   ([statuses.md](../maintain-source/references/lifecycle/statuses.md)).
2. Call `query_graph` with `command: status`. If the graph is stale, call `rebuild_graph`.
3. Call `validate`. Several steps read its warnings, so run it once and keep the result.
4. Fix the **date of the previous pass**: ask the person, or take it from the request. If there was
   no previous pass, say so: step 5 then audits every binding evidence document. If the person
   doesn't know the date, use the last 30 days and say so.

## Steps

Steps that change a status run first. Within the conversation, each status change is one question
and everything else goes into one batch at the end
([conversation.md](../maintain-source/references/conversation.md)).

To run a brief, start a subagent with the brief's text and its inputs. Without subagents, follow the
brief yourself and keep its read-only limit. Briefs detect only: check each finding against the
documents before you take it to the person. Step 4 checks a sample instead, as its candidate test
says.

### 1. Open decisions

1. **Take the inventory.** For each initiative, call `list_documents` once per type:
   `doc_type: question` with the open question type's first status, and `doc_type: decision` with
   the decision type's first status. Query each type on its own, because one status name can belong
   to several types. Then list the decisions that wait on a condition: `list_documents` with
   `doc_type: decision` and `waiting: true`, which shows each `waits_on`. A decision written before
   the field existed may state its condition only in its body: `search` the initiative for the
   wording a condition takes, such as "waits on", "until", or "blocked by", and read each hit's
   body. Moving a condition you confirm into `waits_on` is a batch line.
2. **Batch by subject.** Put documents that cite each other, or share a cited ID, in one batch:
   start from each document's `links` and its `find_references` result, and merge batches that share
   members. Split a batch above 6 documents along its weakest link. A document that touches two
   batches goes in one and in the other's `context`. Past about 6 documents the reading turns into
   skimming, and skimming is where a partial answer gets read as a full one.
3. **Run** [brief-open-decision-triager.md](./references/brief-open-decision-triager.md) on each
   batch with `batch`, `context`, `initiatives`, and `today`. It proposes one outcome per document,
   with a quote, an ID, and a section for each proposed status change, and checks each waiting
   condition.
4. **Reconcile the batches.** Every inventory ID has exactly one row. When a decision would resolve
   an open question, the open question's row names the decision and the decision's row carries
   `resolves`. Re-read a row that depends on another batch's verdict against that verdict. Rows with
   `load_bearing` citations go first.
5. **Ask** about each proposed status change on its own, in that order. The `amendments` of an
   `accept` row go into its question and on to the challenge gate. A row with `reverses` names the
   earlier call it reverses in its question. Apply the answers with
   `maintain-source` transition § Applying a triage outcome. `keep` changes nothing; report its
   reason and next step.
6. **Batch the rest**, each line with the mode that applies it: the `amendments` of an
   `accept after` row, the dated note that narrows an open question after a partial answer, and each
   `hygiene` finding, as body edits through `maintain-source`. A condition with `met: yes` gets a
   dated note in the decision body that says where it was met; the decision keeps its status. Report
   `met: no`, `met: unclear`, and `not_checked` under Not checked.

### 2. Open reports

Call `list_documents` with `doc_type: report` and the report type's first status. Take the reports
in severity order, high first, then those with none. For each report:

1. Read it, then read each document in its `related_sources` and check that each is still `live`.
   A report about a retired document might be stale already.
2. Propose a severity if it has none: `high` when a binding rule is broken or two binding decisions
   contradict each other, `medium` when drift has a workaround or evidence is weak, `low` for the
   rest. A severity marks that a person has read the report, so write it only after the answer: put
   it in the report's question, or in the batch when the report stays open.
3. Propose: act on it, decline it (`resolved` with `action: no-action-needed` and the reason), or
   keep it open with its severity. To act, name the fix by the report's type, with the mode that
   applies it:
   - `drift`: give the decision the `update` disposition of `maintain-source` transition, or refresh
     the wiki page with `maintain-knowledge` refresh. A fix in code is out of scope: say so in the
     resolution.
   - `contradiction`: take the pair through step 3's options for a `contradiction`.
   - `missing-evidence`: write the evidence document with `maintain-source` create mode, and add it
     to the decision's `links`.

   Common reasons to decline: a related source was retired since the report was filed, the drift is
   intentional and recorded elsewhere, the reporter misread the rule, or the report repeats one
   already resolved.

Each close is one question. `maintain-source` transition closes the report.

### 3. Contradictions and redundancy

Run [brief-group-reader.md](./references/brief-group-reader.md) per initiative with `initiative` and
`find: [contradictions, redundancy]`. The brief builds its groups from `topic/*` tags and `search`,
not from graph edges: a document that links nothing sits in no `query_graph` cluster, and
`query_graph contradictions` lists only status conflicts between linked documents. Call
`query_graph` with `command: orphans` and the initiative, and check that the brief's
`documents_read` holds every `live` orphan. Run the brief again with `ids` for each one it missed:
the orphan and the documents a `search` on its subject returns. If the brief bounded its group, run
it again per `topic/*` tag with `topic` and `initiative`.

Turn the findings into a consolidation plan:

- **Redundancy.** One disposition per document: `keep`, `update`, `merge-into <target>`,
  `supersede <successor>`, or `retire`. For `merge-into`, name the passages that move, the target
  section, and the wording. For `update`, quote the stale text and give its replacement. A
  provisional member can't retire: its disposition is `reject`, naming the document that overtook
  it, and transition § Applying a triage outcome applies it.
- **A `contradiction`.** Offer options that map onto the dispositions: supersede the losing side
  (`supersede <winner>`), `update` one side to narrow it, write a reconciling decision in `draft`
  with `maintain-source` create mode, or keep both and name the tension in each side's Consequences.
  For a partial reconciliation, name the side left uncovered.
- **A `tension`, or a `kind: structural` pair** with no semantic finding on the same subject: a
  batch line, such as naming the tension in Consequences or fixing a reference. Each `uncited` pair
  is a batch line that adds the assumed document to `links`. A `reconciled` pair needs nothing.

`merge-into`, `supersede`, `retire`, `reject`, each contradiction, and an `update` that changes a
binding document's Decision are one question each, because each changes what binds. Everything
else goes into the batch. `maintain-source` transition § Applying a consolidation plan applies the
plan. After it applies, check each group: `list_documents` with the group's tags gives the count
before and after, no contradiction in the group is left without an answer, and the surviving
documents tell the decision chain as one story. Report the counts and any gap under Decisions.

This step runs on request for one topic as well: "these decisions contradict", "too many decisions
here".

### 4. Gaps in the graph

Run [brief-graph-gaps.md](./references/brief-graph-gaps.md). It applies
[candidate-test.md](./references/candidate-test.md) and returns two kinds of gap:

- **A missing document.** A subject with no governing document: a cluster from `query_graph`, such
  as evidence that converges with no `live` decision, or a document that says itself that no
  decision covers the subject. A `decision` candidate becomes a decision in its type's first status,
  a `question` candidate an open question in its type's first status, and a `context` or `report`
  candidate a page candidate for `maintain-knowledge` generate § One page.
- **A missing link.** Two documents that should name each other in `links` and don't. With 2 or
  more initiatives in the pass, the brief also looks across initiatives.

Before the proposals reach the person, run the check in
[candidate-test.md § Verification](./references/candidate-test.md#verification) instead of checking
each row: one sampled proposal of each kind, and a failed sample discards every proposal of that
kind. Report which proposal you sampled and whether it passed.

Each draft decision is one question, because it puts a proposed decision on the record. The other
candidates and all the links go into the batch. If the person wants to research a candidate first,
hand `research-topic` its `members` list, not only the thesis.

The brief sends each contradiction or redundancy it meets to `route_out`, not to the proposals. Run
[brief-group-reader.md](./references/brief-group-reader.md) with `ids` set to each entry's members.
A confirmed finding joins the step 3 plan, as a question or a batch line by the step 3 rule; if the
step 3 questions are already asked, ask it next. Report each entry the reader didn't confirm, with
its detail, so no routed entry drops silently.

### 5. Drift in conclusions

Two halves:

- **Mechanical, no brief.** Search `output/` for `_Source: <ID>` citations, and resolve each ID with
  `read_document`. A citation of a document that isn't `live`, or of an ID that doesn't resolve, is
  a finding. So is a citation of a source other than a binding decision, such as an evidence
  document or a draft decision, whose `(<doc_type>, <status>)` qualifier is missing or names another
  status: the workspace `AGENTS.md` rule "Cite what you build on" requires it. For `links`, take the
  `stale_ref` and `self_superseded_ref` warnings from `validate`: they cover a `live` document's
  links to every document that isn't `live`, except a `resolved` one, which records how a question
  was settled. Report each finding with its file, the cited ID, and its status.
- **Claims and rules.** Pick the evidence documents whose figures and the decisions whose rules can
  disagree with older claims, with `list_documents`. Replace `DATE` with the date of the previous
  pass:
  - `superseded_evidence`: `doc_type: evidence`, `status: superseded`, and `date_since: DATE`. A
    status change writes the `date` field. A document a migration superseded keeps its old date
    and doesn't show here.
  - `changed_evidence`: `doc_type: evidence`, `changed_since: DATE`, and `exclude_status` set to the
    statuses that aren't `live`. It counts each document's last commit, and documents with
    uncommitted changes.
  - `superseded_decisions` and `changed_decisions`: the same two calls with `doc_type: decision`.
    For `changed_decisions`, also exclude the decision's first status: a provisional decision sets
    no rule yet.

  With no previous pass, put every binding evidence document in `changed_evidence` and every binding
  decision in `changed_decisions`. If the workspace isn't in git, `changed_since` finds nothing: say
  so under Not checked and do the same. Run
  [brief-corpus-claim-auditor.md](./references/brief-corpus-claim-auditor.md) with all four lists.
  It returns every place in `source/` and `output/` that asserts a figure other than the current
  one, or follows a rule that a later binding decision or evidence document replaced.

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

1. One question at a time, in step order: triage outcomes, report closes, the step 3 questions
   (with those from step 4's `route_out`), and draft decisions.
2. One batch with every other action, numbered, each with its step, its reason, its sources, and
   the skill and mode that applies it.
3. Apply the `maintain-source` answers first, status changes before body edits, and the
   `maintain-knowledge` lines last: a page refreshed before its source changes derives from the old
   decision again. Then run `rebuild_graph` and `validate`.
4. Compare the final `validate` with the one from the start. The pass's own changes create
   warnings, such as a `stale_ref` to a document it retired or a `wiki_page_stale` page whose source
   it changed. List each new warning as a follow-up, and offer to run step 6 again for the new page
   warnings.

## Returns

The result goes to the chat. If the person wants a record, save it in `output/documents/`.

| Field | Value |
| --- | --- |
| Scope | Steps and initiatives run, and those skipped |
| Decisions | Each question, its answer, and what was applied |
| Pattern | What the shape of the step 1 result says, in one sentence: many dormant rows mean the initiative proposes more than it decides, many `accept` rows with `load_bearing` citations mean decisions are taken in practice and never recorded, and many `keep` rows waiting on one condition mean that condition is the bottleneck |
| Batch | Lines approved, struck, and changed |
| Not checked | Every step or check that couldn't run, and why |
| Validation | The final `validate` result, and the warnings the pass created |
