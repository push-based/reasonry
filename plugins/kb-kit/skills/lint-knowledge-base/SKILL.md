---
name: lint-knowledge-base
description: "Audit the health of the whole knowledge base — source documents, the wiki, authored agent artifacts, and the workspace's own skills and sub-agents — in one sweep, and route each finding to the skill that can fix it. Use when: checking workspace health, auditing after bulk changes, finding broken or stale cross-references, looking for coverage gaps, or asking whether anything has drifted. NOT FOR: applying the fixes (each finding names its own skill and mode); verifying one artifact at authoring time (use author-agent-artifact Phase 4); writing or changing documents."
argument-hint: "Optional surface (source/wiki/output/skills/all, default all) + optional initiative slug"
---

# Lint Knowledge Base

Detect only. This skill finds and ranks; every fix belongs to the skill that owns the surface.

`source/` → `wiki/` → `output/` is one drift chain. A decision changes in `source/`, the wiki page
derived from it goes stale, and the agent artifact derived from that page keeps enforcing the old
rule. Auditing one link at a time is how the last one goes unchecked — and it is the link that costs
most, because a stale wiki page waits for a reader while a stale always-on rule applies itself on
every interaction.

## Scope

| Surface | Holds | Checks |
| --- | --- | --- |
| `source/` | ADRs, RFCs, EVIDs, reports, plan/context | [surface-source.md](./references/surface-source.md) |
| `wiki/` | the synthesized page layer | [surface-wiki.md](./references/surface-wiki.md) |
| `output/` | authored agent artifacts and documents | [surface-output.md](./references/surface-output.md) |
| `.claude/` | this workspace's own skills and sub-agents | [surface-skills.md](./references/surface-skills.md) |

Default is all four. A user naming one surface gets that one, and the report says which were skipped
so a partial sweep is never mistaken for a clean one.

`.claude/` is the surface that writes the other three. It was exempt from its own apparatus until the
sweep that found `maintain-source/SKILL.md` announcing "Four groups" over a three-row table — the
exact defect class its own sub-agent exists to catch. A defect here does not sit in one document; it
propagates into every document the skill goes on to write.

Scoping to an initiative: pass `initiative: "<slug>"` to every `list_documents` and `search` call, and
limit reads to `source/initiatives/<slug>/`.

## Step 1: Shared Preamble

Run once, whatever the scope. Every surface reads from what this produces.

1. Call `query_graph` with `command: "status"` — is the graph fresh?
2. If stale, call `rebuild_graph` (no parameters).
3. Call `validate` with `target: "xrefs"` — cross-reference integrity across the whole workspace.
4. Call `query_graph` with `command: "contradictions"` — related pairs with conflicting statuses.
5. Call `query_graph` with `command: "clusters"` — Louvain communities. Check the `trustworthy` flag before acting on one.
6. Call `query_graph` with `command: "coverage"` — accepted ADRs with no derived coverage.

Steps 3–6 span surfaces by construction, which is why they are here rather than run twice with
different filters. A broken xref does not belong to `source/` or to `wiki/`; it belongs to the pair.

## Step 2: Per-Surface Checks

Read the reference file for each surface in scope and run its checks. They assume Step 1 has run.

## Step 3: Rank

One vocabulary for the whole sweep. A finding's tier is set by **what it costs while it stands**, not
by which surface it sits on.

| Tier | Means | Examples |
| --- | --- | --- |
| **Blocker** | Something is enforcing or asserting a falsehood right now | An agent artifact citing a superseded ADR · broken IDs · invalid frontmatter |
| **Should fix** | A reader or agent will be misled, but not immediately | Stale citations, coverage gaps, weak foundations, unresolved proposals aging |
| **Nice to have** | Untidy, no wrong outcome | Orphans, field-name inconsistency, background duplication |

An `output/` artifact enforcing a retired decision outranks every `source/` and `wiki/` finding.
It is the only layer that acts without being read.

A `.claude/` defect outranks even that. An artifact enforces one wrong rule; a defective skill writes
wrong artifacts for as long as it stands. Broken dispatch and broken references here are blockers on
that ground alone.

## Step 4: Report

```markdown
## Knowledge Base Health — YYYY-MM-DD

Scope: source · wiki · output · .claude   (or: source only — the rest not checked)

| Surface | Check | Status | Issues |
| ------- | ----- | ------ | ------ |
| source  | …     | ✅/⚠️/❌/➖ | … |
| wiki    | …     | ✅/⚠️/❌/➖ | … |
| output  | …     | ✅/⚠️/❌/➖ | … |
| .claude | …     | ✅/⚠️/❌/➖ | … |

### Findings

| Tier | Surface | Finding | Affected | Route |
| ---- | ------- | ------- | -------- | ----- |
```

Use **➖ not checked** — never ✅ — for a check that could not run. A check with nothing to read
reports nothing, and recording that as a pass is how an unwired loop stays unwired.

## Step 5: Route

Every finding names the skill and mode that fixes it. See [routing.md](./references/routing.md).

Offer the fixes; do not apply them. Ask: **"Which findings to act on? (blockers / all / a specific
tier / skip)"** and hand each accepted group to its owning skill.

## Returns

| Field | Value |
| --- | --- |
| Scope | which surfaces ran, and which were skipped |
| Findings | by tier, each with its surface, its evidence, and its route |
| Not checked | every check that could not run, and why |
| Graph | whether it was rebuilt, and the node/edge count |
