# Mode: Author Skill

Skills are multi-step developer workflows triggered on demand. Each skill is a named folder
containing a `SKILL.md` and optional assets.

---

## When to Use a Skill (vs Other Types)

| Skill is right when…                                      | Consider Rules instead when…         |
| --------------------------------------------------------- | ------------------------------------ |
| Developer explicitly triggers it for a specific task      | Knowledge should be always-on        |
| Workflow has multiple phases with decision points         | It's a set of rules, not a procedure |
| It scaffolds, diagnoses, migrates, or validates something | No files are created or modified     |
| It warrants an on-demand command in your agent/editor     |                                      |

---

## File Structure

```
<agent-root>/skills/<name>/
├── SKILL.md            ← Required — workflow instructions
├── references/         ← Optional — supplemental guidance loaded on demand
│   └── <topic>.md
└── assets/             ← Optional — templates and boilerplate
    └── <template>.md
```

Keep `SKILL.md` under ~500 lines. Move supplemental content into `references/` files and link
them with relative paths.

---

## SKILL.md Frontmatter

```yaml
---
name: <name> # Required — must match folder name exactly
description: >
  [First sentence: what it does. Second sentence: Use when: phrase1, phrase2, phrase3.
   Third sentence: NOT FOR: anti-trigger-phrase1, anti-trigger-phrase2.]
---
```

The `description` is the **discovery surface** — it is what the agent uses to decide whether to
load this skill. It must:

- State concisely what the skill produces
- Include explicit **trigger phrases** the developer would naturally say
- Include **NOT FOR** guards to prevent mis-triggering on adjacent tasks
- Use keyword synonyms (e.g., both "migrate" and "decompose"; both "scaffold" and "create")

---

## SKILL.md Body Structure

```markdown
# [Skill Name]

[1–2 sentence overview of the workflow and its output]

[N]-phase workflow: **Phase1 → Phase2 → Phase3 → ...**

---

## Phase 1: [Name]

**Purpose:** [Single sentence — what this phase accomplishes]

### Steps

1. [Concrete action]
2. [Concrete action]

**Sub-agent dispatch (if applicable):** dispatch the `<name>` sub-agent with prompt:

> "[SA prompt with variable placeholders]"

### Exit criteria

[Condition that must be true before proceeding to Phase 2]
[Developer checkpoint if approval needed: "👤 Developer confirms [X]"]

---

## Phase 2: [Name]

...
```

---

## Workflow Design Principles

1. **Phases over steps** — Group related steps into named phases. Each phase has a single clear
   purpose and explicit exit criteria.

2. **Developer checkpoints** — Mark decision points with `👤 Developer confirms [X]`. Never
   proceed past a checkpoint without confirmation. Use them at:
   - End of discovery (before acting on findings)
   - Before any destructive or irreversible step
   - When the developer must choose between alternatives

3. **Sub-agent dispatch** — Delegate parallel scanning and large directory reads to sub-agents.
   Do not inline large file enumerations in the skill's own steps. Document each dispatch with
   the exact prompt to send.

4. **Complexity gate** — For non-trivial workflows (3+ phases, multiple decision points), add a
   Phase 1.5 that decides whether to first draft a short spec/plan document for the workflow
   before execution. See a `scaffold-module` skill as the reference pattern.

5. **Reference files** — Move long decision trees, pattern catalogs, and template content to
   `references/` files. Link them inline: `Read [decomposition-patterns.md](./references/...)`.

---

## Description Quality (Most Important)

Weak descriptions cause the skill to not be found. Strong examples:

**Weak:** "A skill for working with modules."

**Strong:**

> "Scaffold a new module in the initiative's codebase with correct paths, convention-compliant
> imports, and required boilerplate. Use when: creating a new module, adding a feature package,
> setting up a shared library, generating a new component with the initiative's conventions.
> Triggers on phrases like 'scaffold module', 'create module', 'new package'. NOT for editing
> existing modules, one-off scripts, or business-logic changes."

---

## Naming and Location

- **Folder name**: `<verb>-<noun>` slug — e.g., `audit-dependencies`, `validate-exports`,
  `migrate-legacy-module`
- **Name field**: Must match folder name exactly
- **Location**: `<agent-root>/skills/`

---

## Before You Write — Check Existing Skills

List the contents of `<agent-root>/skills/` and read the frontmatter (`name`,
`description`) of each existing `SKILL.md` to assess overlap.

If the new skill overlaps with an existing one, consider whether the existing skill can cover it
with a new phase or branch rather than creating a duplicate.

---

## Quality Checklist

Confirm each item. If a check fails, apply the resolution.

- [ ] `name` matches folder name exactly. _If not:_ rename the folder or the `name` field to match.
- [ ] Description has trigger phrases (specific) and NOT FOR guards. _If not:_ add them — weak descriptions prevent skill discovery.
- [ ] Each phase has a single-sentence purpose and exit criteria. _If not:_ add a "Purpose:" line and an "Exit criteria" block to any phase missing them.
- [ ] Developer decision points are marked with `👤`. _If not:_ add `👤 Developer confirms [X]` at every point requiring human judgment.
- [ ] Sub-agent dispatch is documented for any parallel work. _If not:_ add a dispatch block with the exact prompt and expected return format.
- [ ] `SKILL.md` stays under ~500 lines; large content moved to `references/`. _If not:_ extract the largest non-workflow sections into `references/` files and link them.
- [ ] No duplication with existing skills (checked above). _If not:_ merge the overlapping capability into the existing skill as a new phase or branch.
- [ ] **Every non-checkpoint step is agent-executable** — if a step describes a human action, it must be a `👤` checkpoint. _If not:_ convert the step to a `👤` checkpoint or remove it.
- [ ] All workflow steps traceable to knowledge gathered in Phase 2 (sourcing). _If not:_ remove untraceable steps or add the missing source reads to Phase 2.
