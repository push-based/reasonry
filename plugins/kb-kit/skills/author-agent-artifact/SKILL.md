---
name: author-agent-artifact
description: >
  Author agent instruction files — rules, skills, sub-agents, tool integrations — as structured
  markdown in output/ai/, sourced from the initiative's knowledge base. Use when: adding agent
  capabilities to an initiative's workflow, encoding conventions as always-on rules, creating a
  skill for a multi-step task (scaffold, migrate, diagnose, validate), designing a parallel
  read-only sub-agent for analysis, bundling external/MCP tools into a keyword-activated
  integration, authoring an agent artifact. Output paths resolve from the target initiative's
  manifest. NOT FOR: editing the initiative's application/source code, building product features,
  or general documentation tasks.
argument-hint: 'Initiative slug + the capability (e.g. "my-initiative: rules for API naming conventions")'
---

# Author Agent Artifact

Author agent instruction files for an initiative's agent system — the rules, skills, sub-agents, and
tool integrations that shape how a coding agent works on the initiative. Artifacts are written as
structured markdown; output paths are resolved from the target initiative (see "Target initiative"
and Output Locations).

The five artifact types are framework-neutral concepts. They map to whatever your agent framework
calls them:

| Type             | Concept                                                                    |
| ---------------- | -------------------------------------------------------------------------- |
| Rules            | Always-on project rules / instructions the agent applies every interaction |
| Skill            | On-demand, multi-step workflow the developer triggers for a task           |
| Sub-agent        | Parallel / isolated read-only helper that returns a structured report      |
| Tool integration | A bundle of external / MCP tools + knowledge, activated by keyword match   |
| Hook             | Deterministic guardrail that runs at a lifecycle event and can block       |

**Rules vs Hook is the distinction most often got wrong.** A rule is prose the agent *should*
follow; a hook is code that *enforces*. An intent whose violation is unacceptable — destructive
commands, secret exfiltration, edits to generated files — belongs in a hook. Filed as a rule it
becomes unenforceable prose that reads like protection and provides none.

Artifacts are structured markdown. Add YAML frontmatter only if your agent framework needs it.

All artifact content **must be sourced** from the initiative's knowledge base — never invented. The
wiki (`wiki/<slug>/`) is the synthesis and routing layer that points to the underlying source
documents in `source/initiatives/<slug>/`. Both layers are required: wiki for orientation and
routing, source documents for authoritative content.

**Which documents may be cited:** accepted ADRs, EVIDs of any status, and `context`/repo docs for
terminology only; never an RFC, a non-accepted ADR, a `plan`, or a `report`. Citations to anything
other than an accepted ADR carry a `(<doc_type>, <status>)` qualifier so the human approving the
artifact can see the trust level. Initiatives that record their knowledge as evidence rather than
decisions are sourceable on the same terms.

**The RFC ban is absolute here, and stricter than `author-output-document` on purpose.** That skill
permits an RFC citation for the bare fact that an open question exists. This one does not, in any
form. An artifact is **enforcement**: a rule grounded on an open question enforces a position nobody
has taken, and it enforces it on every interaction without a reader present to weigh the hedge. A
document merely describes, so it can report an uncertainty honestly. Do not import that carve-out —
the difference is deliberate, not an oversight in one of the two files.

**Target initiative:** every artifact belongs to one initiative. Determine its slug from the request
(ask if unstated), then resolve its agent output root `<agent-root>`: the `agent.root` field in
`source/initiatives/<slug>/initiative.json`, or `output/ai/<slug>-agent/` if unset. (Example:
`my-initiative` → `output/ai/my-initiative-agent/`.) All output paths below are relative to
`<agent-root>`.

**Workflow: Classify → Source → Author → Verify → Confirm**

---

## Phase 1: Classify

Identify the artifact type. Use the decision table, then ask clarifying questions if still
ambiguous.

### Decision Table

| If the capability is…                                                                                                                                                                                | Create a…            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| A **hard guardrail** whose violation is unacceptable and whose check is mechanical: block destructive commands, deny writes to generated/vendored paths, run validation after every edit             | **Hook**             |
| Always-active **code-enforceable** project facts: import rules, naming conventions, file placement, API constraints, dependency direction. _Not_ human-process rules (ownership, approvals, SLAs, timelines). | **Rules**            |
| A multi-step developer workflow triggered on demand: scaffold, diagnose, migrate, validate, audit                                                                                                   | **Skill**            |
| A read-only or specialised agent that runs in parallel or with isolated context: scanner, analyser, validator that runs alongside a parent skill                                                    | **Sub-agent**        |
| A dynamic bundle of MCP tools + knowledge that activates by keyword match: external tool integration (issue tracker, version control, CI, monorepo graph)                                            | **Tool integration** |

Check the Hook row first — it is the row most often skipped. If the answer to _"what happens if the
agent simply doesn't comply?"_ is unacceptable, and the check needs no judgment, it is a Hook.

### Clarifying Questions (use if ambiguous)

1. **Enforcement**: "If the agent simply doesn't follow this, is that acceptable?"  
   — Unacceptable **and** mechanically checkable → Hook; Acceptable → Rules or one of the others

2. **Frequency**: "Should this run on every interaction automatically, or only when triggered?"  
   — Always → Rules or Hook; Triggered → Skill or Sub-agent or Tool integration

3. **Writes or reads**: "Does this create/modify files, or only read and report findings?"  
   — Read-only parallel analysis → Sub-agent; Multi-step with writes → Skill

4. **External tools**: "Does this need to call an external API or MCP server?"  
   — Yes → Tool integration; No → one of the others

5. **Scope**: "Is this a single focused action, or a multi-phase workflow with developer decisions?"  
   — Single action → a Rule, Hook, or Sub-agent; Multi-phase → Skill

Once type is determined, announce: _"I'll create a [type] named '[name]' for [capability]."_

### Navigation and grounding requests

Some requests are really _"the agent needs to **find** the right code before acting"_ — stale
symbol lookups, wrong-file edits, missing call sites. No authored artifact fixes that. It is a
**tool-selection** matter: the agent needs a language server, code-graph, or index tool wired in.

Say so and stop, rather than authoring a rule that tells the agent to "be careful to find the right
file." That rule cannot work — it asks prose to do a tool's job.

---

## Phase 2: Source Knowledge

Before writing any artifact, gather the initiative's knowledge relevant to the capability.

Follow the full protocol: [knowledge-sourcing.md](./references/knowledge-sourcing.md)

**Sufficiency check:** Sourcing is complete when every rule or guidance point traces to a specific
section of an **admissible** source, every non-accepted-ADR citation carries its
`(<doc_type>, <status>)` qualifier, no referenced source has unread dependencies, and the wiki
routing page has been consulted. Never write rules, guidance, or workflow steps that aren't
traceable to an admissible source — if the initiative has none for the capability, say so rather
than authoring it.

---

## Phase 3: Author

Load the mode reference for the determined artifact type and follow it completely:

| Type             | Mode Reference                                    |
| ---------------- | ------------------------------------------------- |
| Rules            | [mode-steering.md](./references/mode-steering.md) |
| Sub-agent        | [mode-subagent.md](./references/mode-subagent.md) |
| Skill            | [mode-skill.md](./references/mode-skill.md)       |
| Tool integration | [mode-power.md](./references/mode-power.md)        |
| Hook             | [mode-hook.md](./references/mode-hook.md)         |

Each mode reference covers: format, structure, naming, location, quality checklist, and
anti-patterns specific to that type.

---

## Phase 4: Verify

Before confirming anything, run the integrity gate on what you just wrote:

```bash
node <this skill's directory>/scripts/verify-artifact.mjs <artifact-path>
```

Exit 0 proceeds; exit 1 means at least one reference the artifact names does not resolve — **fix it
and re-run.** Paste the actual output into your reasoning; do not summarise it as "checks passed."

Full protocol, including the invariant check for rewrites: [verify.md](./references/verify.md)

This gate is integrity-only — it does not judge quality or run evals.

---

## Phase 5: Confirm

After writing all files, confirm with:

> "Created [type] **[name]** at `[path]`.  
> Verify: [N] references resolved — PASS.  
> Sources used: [source IDs with `(doc_type, status)` for anything other than an accepted ADR, plus wiki pages].  
> Key rules/guidance encoded: [2–4 bullet summary]."

For a **Hook**, add what the developer must do next — it is not active until installed:

> "Not yet active. `install.md` carries the config stanza for the consuming repo to add.  
> Ships **warn-only**; promote to blocking after it runs clean against real work."

### Record the back-link

`lint-knowledge-base` sweeps `output/` directly: it resolves every `_Source:` annotation against the
cited document's current status, so an artifact enforcing a superseded ADR is caught whether or not any
page points at it. The back-link is not what makes the artifact visible.

What the back-link adds is the other hop. A wiki page can be **refreshed** — its synthesis reworded,
its emphasis moved — with every cited ADR still `accepted`. The `_Source:` check sees nothing wrong,
because nothing about the source changed; only the reading of it did. `wiki-staleness-scanner` catches
that, and only for artifacts a page declares in `agent_refs`.

You are the only step that knows which page fed which artifact. Record it now:

1. For each wiki page used as a routing source in Phase 2, propose adding this artifact to that
   page's `agent_refs` — a **rule id** (`R-01`) for a single rule in a rules file, or the
   **artifact path** (`output/ai/<slug>-agent/skills/foo/SKILL.md`) for a skill, sub-agent, hook,
   or tool integration.
2. Show the frontmatter diff and get approval before writing.
3. Write **only** the `agent_refs` field. Never touch page body, `sources`, `last_updated`, or any
   other field — those belong to `maintain-wiki`.

If the user declines, say plainly what is lost: the artifact is still swept for source drift, but a
page reworded without its sources changing will not reach it. `lint-knowledge-base` reports the missing
back-link on its next run and routes it here. Do not skip the offer silently.

If the artifact is always-on steering and **most or all** of its rules rest on something other than
accepted ADRs, say so explicitly in the confirmation — e.g. _"All 6 rules are grounded on draft
evidence; none has an accepted ADR behind it."_ This is not an error (some initiatives record
knowledge as evidence by design), but it is what the approver most needs to know.

---

## Output Locations

Paths are relative to the initiative's agent root `<agent-root>` (resolved in "Target initiative"
above — e.g. `my-initiative` → `output/ai/my-initiative-agent/`). All artifacts are structured
markdown; add YAML frontmatter only if your agent framework needs it.

| Type             | Output path                                                    |
| ---------------- | -------------------------------------------------------------- |
| Rules            | `<agent-root>/rules/<slug>/<file>.md`                          |
| Sub-agent        | `<agent-root>/agents/<name>.md`                                |
| Skill            | `<agent-root>/skills/<name>/SKILL.md`                          |
| Tool integration | `<agent-root>/tools/<name>/` (manifest + `mcp.json`)           |
| Hook             | `<agent-root>/hooks/<name>/` (`HOOK.md` + script + `install.md`) |

**Artifacts are authored, never installed.** Everything lands under `<agent-root>` for a consuming
repo to adopt. Do not modify this workspace's own agent configuration as a side effect of authoring
— a hook's activation stanza goes in its `install.md`, for the consuming repo to apply.

---

## Context Compaction Resilience

If context is compacted mid-workflow, re-read in this order:

1. This file (SKILL.md) — to recover the workflow and classification
2. The mode reference for the artifact type being authored (from Phase 3 table)
3. The source IDs recorded during Phase 2 sourcing — re-read each one
4. The draft artifact (if partially written) — to resume from current state

Then re-run Phase 4 regardless of how complete the draft looks — the verify script is cheap, and a
half-written artifact is exactly where dangling references come from.

To survive compaction: after Phase 2 sourcing completes, record the sourced IDs **with their
`doc_type` and `status`** (Step 4 of the sourcing protocol) plus the wiki pages read, in a scratch
note or as a comment block at the top of the draft artifact before beginning Phase 3. Recovering a
status means re-reading the document, so losing it is the expensive part.
