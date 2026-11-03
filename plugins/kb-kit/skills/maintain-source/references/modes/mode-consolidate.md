# Mode: Consolidate

Reduce a group of related documents to the minimum set that tells one coherent story, where every survivor makes a distinct decision.

Two reasons bring you here, and they change the survey and the assessment lens, not the rest of the procedure:

| Entry reason | Question | Lens (Step 3) |
| --- | --- | --- |
| **Too many** — a domain has accumulated ADRs faster than it has made decisions | Does each one earn its place? | 3a. Earns standalone |
| **They conflict** — lint reported contradictions, clusters, or repeated titles | Do they agree with each other? | 3b. Pairwise |

Run both lenses where both apply. Redundancy and contradiction usually arrive together.

## Step 1: Scope the Group

1. Call `search` with domain keywords to find candidates by concept — this catches documents the tags miss.
2. Call `list_documents` with `tags: ["<domain>"]` as a structural cross-check.

Name the group explicitly before reading anything. A group that grows during the assessment is a second consolidation, not a wider one.

## Step 2: Survey

Read every ADR/RFC in the group in full. Two sub-agents pre-build the Step 3 tables; dispatch by entry reason, or both.

> Dispatch the `corpus-redundancy-scanner` sub-agent with the ID set or the topic. It returns clusters
> by redundancy type — duplicate, overlap, spread, subsumption, unformalised supersession — and per
> cluster a canonical survivor, what unique content each member holds, and an estimated
> consolidation loss. For a corpus-wide reduction, run `mode: sweep` first to find which topics even
> have candidates.

> Dispatch the `corpus-contradiction-auditor` sub-agent with `mode: topic; topic: "<group domain>";
> initiative: "<slug>"`. It returns the semantic accepted↔accepted contradictions that
> `query_graph contradictions` cannot see, with quotes, locations and reconciliation status.

Both detect only. Verify their findings against the source documents; every disposition in Step 4 stays yours.

## Step 3: Assess

### 3a. Earns standalone

**Earns it** (any one): a distinct decision no other document makes · an external dependency cites it by ID · it is an operational reference (PRs, tooling, runbooks) · it defines a gate, threshold, or compliance rule.

**Does not**: a subset of a broader document · unique content of one paragraph or less · historical context only · relocated from a sunset initiative that has a native equivalent here.

| Document | Core decision (1 sentence) | Unique content | Redundant with | Depended on by |
| --- | --- | --- | --- | --- |

### 3b. Pairwise

For every pair in the group:

| Check | Question |
| --- | --- |
| Redundancy | Same decision stated twice? |
| Contradiction | Conflicting decisions on the same subject? |
| Supersession | A later document effectively replaces an earlier one, with nothing recorded? |
| Subsumption | A comprehensive document fully contains a narrower one? |
| Drift | An earlier document's Context rests on assumptions since invalidated? |
| Dependency gap | A assumes B's decision without citing it? |

Present as `| A | B | Finding | Evidence — quote both | Proposed disposition |`.

## Step 4: Disposition Plan

Every document in the group gets exactly one disposition. A document with none was not assessed.

| Disposition | What happens |
| --- | --- |
| **keep** | Tag, fix cross-references, no content change |
| **update** | Edit the body in place — stale context or details |
| **merge-into:{target}** | Move the unique content to the target, then retire this one |
| **supersede** | Retire it in favour of a named successor |
| **archive** | Retire it with no successor |

For a merge, name the passages that move, the target section, and the rewording. For an update, name what is stale and its replacement.

**Multi-domain check.** For each document marked merge / supersede / archive that carries tags from more than one domain: does it contribute a distinct decision to the *other* domain? If yes, split it, retag it, or defer it — retiring it here silently removes a decision from a group nobody reviewed.

Ask: **"Proceed? (yes / modify / skip)"**

## Step 5: Execute

| Disposition | Actions |
| --- | --- |
| **keep / update** | Apply edits, fix cross-references |
| **merge-into** | Add the content to the target body first, then retire the source with `succeeded_by: ["{target}"]`. The banner says *absorbed*, not merely replaced. The target gets nothing — succession is authored on the retiring document only |
| **supersede** | Retire with `succeeded_by` naming the successor |
| **archive** | Retire with no successor |

Retirement mechanics — the status, the field, the file move, and what the banner must say — are in [status-transitions.md](../lifecycle/status-transitions.md) § Retiring a Document. Use `transition_status` where the target status has a tool path.

Then clean the inbound references to every retired document, per [reference-hygiene.md](../lifecycle/reference-hygiene.md).

## Step 6: Verify

1. Can a new team member understand the complete landscape from the surviving documents alone?
2. Any contradiction left unresolved?
3. Does the decision chain read as one chronological story? Summarise it in 3–5 sentences.
4. Is every survivor's `links` free of retired IDs, and every retirement recorded with `succeeded_by`?

Re-run `list_documents` with the group's tags to confirm the before/after count. Call `validate` with `target: "xrefs"`, then `rebuild_graph`.

## Output

```markdown
## {group} — Consolidation Summary

Before: X documents, Y contradictions, Z redundancies

| Document | Disposition | Detail |
| --- | ----------- | ------ |

After: N surviving documents
Chain: PROJ-NNNN → PROJ-NNNN → PROJ-NNNN
Narrative: ...
```

## Returns

| Field | Value |
| --- | --- |
| Group | how it was scoped, and the documents it held |
| Entry reason | too-many / they-conflict / both |
| Survey | which sub-agents ran, and what each returned |
| Dispositions | one per document, with the unique content each retirement carried |
| Retirements | IDs retired, their successors, and the banner scope written on each |
| References | inbound references cleaned |
| Validation | `validate` result for `xrefs`, and the before/after count |
