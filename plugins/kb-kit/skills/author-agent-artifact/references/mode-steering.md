# Mode: Author Rules

Rules files contain persistent agent knowledge — project facts, architectural rules, and
conventions the initiative's agent applies on every interaction. (Some agent frameworks call these
"steering", "instructions", or "always-on rules".)

---

## When to Use Rules (vs Other Types)

| Rules are right when…                             | Consider a Skill instead when…          |
| ------------------------------------------------- | --------------------------------------- |
| The knowledge applies to most/all of the initiative's tasks | Only needed for a specific workflow     |
| It's declarative rules/facts, not a procedure     | It involves steps, decisions, or writes |
| The agent must have it loaded without being asked | The user explicitly triggers it         |

---

## Activation Mode — Choose Carefully

Many agent frameworks let you scope **when** a rules file loads. If yours does, express the
activation mode in whatever frontmatter your agent uses (only if it needs it). Common modes:

| Mode        | When to use                                                            | Context cost                   |
| ----------- | --------------------------------------------------------------------- | ------------------------------ |
| `always`    | Core rules every task for the initiative needs (import rules, naming)  | High — loaded every time       |
| `fileMatch` | Knowledge for specific file types (e.g. `**/*.component.ts`, `**/*.spec.ts`) | Low — only when matching files |
| `auto`      | Domain knowledge loaded when the user's request matches `description`  | Low — on-demand                |
| `manual`    | Reference docs for explicit load via a `#rules-name` reference         | Zero — never automatic         |

**Prefer `auto` over `always` for anything longer than ~30 rules.** If the initiative already has a
core rules file (e.g. `<slug>-rules.md`) using `always`, don't duplicate it.

### Frontmatter Format (only if your agent needs it)

```yaml
---
inclusion: always
---
```

```yaml
---
inclusion: fileMatch
fileMatch: "**/*.component.ts"
---
```

```yaml
---
inclusion: auto
description: "Caching rules — load when working on cache invalidation, cache keys, TTL policies"
---
```

---

## File Structure

```markdown
---
[inclusion: <mode>          — only if your agent supports activation modes]
[description: "..." if auto]
[fileMatch: "glob" if fileMatch]
---

# [Topic Title]

> [1–2 sentence summary of what this file covers and when it applies]

---

## [Section 1 — descriptive heading]

**[PREFIX]-[NN].** [Imperative statement of the rule.]  
_Source: ADR-PROJ-NNNN §Section Name_

**[PREFIX]-[NN].** [Imperative statement.]  
_Source: EVID-PROJ-NNNN §Result (evidence, draft)_

## [Section 2]

...
```

Citations to anything other than an **accepted ADR** carry a `(<doc_type>, <status>)` qualifier. These
rules are applied silently on every interaction, so the qualifier is the only way the human at the
approval gate can see what a rule actually rests on.

---

## Rule Authoring Guidelines

Rules must be:

- **Actionable in code**: The rule must describe something the agent can enforce when generating,
  reviewing, or modifying code — file placement, import direction, API shape, naming convention,
  module structure, or a validation check. If a rule describes a human process
  (who approves, how long deprecation takes, which team owns what, meeting cadences, SLAs),
  it does not belong in rules.
- **Imperative**: "Never generate…", "Always use…", "Prefer X over Y when…"
- **Specific**: Reference the actual constraint, not a vague principle
- **Traced**: Every rule has a `_Source: <ID> §Section_` annotation, qualified with
  `(<doc_type>, <status>)` for any source that is not an accepted ADR
- **Within what the source establishes**: When grounding on an EVID, check its
  `### Does Not Validate` section — never state a rule broader than the evidence supports
- **Prefixed**: Use the category prefix system (see below)

### Rule Prefix System

Assign each rule a category prefix so IDs stay stable and groupable. Define prefixes that fit the
initiative's own rule categories. Illustrative examples:

| Prefix | Category (example)                  |
| ------ | ----------------------------------- |
| `N`    | Naming conventions                  |
| `I`    | Import / dependency direction       |
| `F`    | File placement / structure          |
| `A`    | API surface constraints             |
| `V`    | Validation checks                   |
| `W`    | Workflow execution                  |

Add new prefixes for genuinely new categories. If the initiative has a core rules file, document the
prefix meaning there when you introduce a new one.

---

## Naming and Location

- **Filename**: `<topic-slug>.md` — lowercase, hyphenated, descriptive
  - Good: `api-naming-conventions.md`, `import-rules.md`, `caching-rules.md`
  - Bad: `rules.md`, `new-rules.md`, `stuff.md`
- **Location**: `<agent-root>/rules/<slug>/`

---

## Before You Write — Check for Overlap

List the contents of `<agent-root>/rules/<slug>/` and read the first
~30 lines (frontmatter + summary) of each existing file to assess what's already covered.

**Do not create a file that substantially duplicates an existing one.** If the new content extends
an existing file, note in the rules file which rules from the core rules file are related, using
"See Rule X-NN."

---

## Quality Checklist

Before finalising, confirm each item. If a check fails, apply the resolution.

- [ ] **Every rule is agent-actionable** — enforces a code constraint (file placement, imports, API shape, naming, validation), not a human process. _If not:_ remove the rule — human-process facts don't belong in rules.
- [ ] Activation mode is justified — `auto` preferred over `always` for new files. _If not:_ change to `auto` and add a `description` field unless the rules are core to every task for the initiative.
- [ ] Every rule has a `_Source:` annotation with a specific source ID and section. _If not:_ remove the rule — it's likely invented rather than sourced.
- [ ] Every cited source is **admissible** — accepted ADR, EVID (any status), or `context`/repo doc for terminology. _If not:_ remove the rule. A non-accepted ADR, an RFC, a `plan`, or a `report` is not a source.
- [ ] Every non-accepted-ADR citation carries its `(<doc_type>, <status>)` qualifier. _If not:_ add it — the approver cannot weigh a source whose status is hidden.
- [ ] No rule states more than its source establishes — for EVID-grounded rules, checked against `### Does Not Validate`. _If not:_ narrow the rule to what the evidence supports, or remove it.
- [ ] Rule IDs follow the prefix system; new prefixes are documented. _If not:_ assign the correct existing prefix, or add a new prefix entry to the core rules file.
- [ ] No rule duplicates one already in the core rules file. _If not:_ merge into the existing rule or add a "See Rule X-NN" cross-reference instead.
- [ ] File name is descriptive and follows the slug convention. _If not:_ rename the file to `<topic-slug>.md`.
- [ ] Content doesn't contradict any accepted ADR. _If not:_ rewrite the contradicting rule to align with the ADR, citing the specific section.
- [ ] Superseded, rejected, or archived documents are not cited (check the frontmatter `status` field). _If not:_ follow `succeeded_by` to the end of the chain and replace the citation with the successor.
