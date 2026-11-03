# Mode: Author Sub-agent

Sub-agents are independent agents with their own context windows. They run in parallel or with
isolated context, return structured results to a parent skill, and carry no state between
invocations.

---

## When to Use a Sub-agent (vs Other Types)

| Sub-agent is right when…                                        | Consider a Skill instead when…                |
| --------------------------------------------------------------- | --------------------------------------------- |
| Task can run in parallel with other work                        | Task must be sequential and interactive       |
| Output is a self-contained report/summary                       | Task involves multi-phase developer decisions |
| You want large scan results isolated from parent context        | You need to write files or scaffold code      |
| Same specialised capability is called by multiple parent skills | It's a one-off workflow                       |

---

## File Format

Structured markdown. Add YAML frontmatter only if your agent framework needs it:

```yaml
---
name: <name> # Required — must match filename (without .md)
description: >
  [What the sub-agent does. What input prompt it expects. What it returns.
   Include invocation phrases for auto-selection.]
tools:
  - read # file reading tools
  - shell # only if it runs scripts
  - "@mcp-server-name" # only if it calls MCP
model: <fast-model-id> # optional — omit to use parent model
---
```

### Tools Field Options

| Value           | Grants                                                |
| --------------- | ----------------------------------------------------- |
| `read`          | All file read tools                                   |
| `write`         | All file write tools — **avoid for read-only agents** |
| `shell`         | Shell command tools                                   |
| `web`           | Web access tools                                      |
| `@builtin`      | All built-in tools                                    |
| `@<mcp-server>` | All tools from a specific MCP server                  |
| `*`             | All tools — do not use unless required                |

---

## Body Structure

```markdown
You are a [role description in one sentence].

## Your responsibilities

- [Specific thing you analyse/find]
- [Return format — describe exact structure of what you send back]
- [What you do NOT do — constraints]

## Input

You receive a prompt from the main agent specifying:

- [Parameter 1] — what it describes
- [Parameter 2] — what it describes

## Output format

Return a structured summary:

**[Section 1]:** [what goes here]
**[Section 2]:** [what goes here]

## Constraints

- READ-ONLY — never modify files
- Return findings to the main agent; do not take further action
- [Any other constraints]
```

---

## Naming and Location

- **Filename**: `<role>-<noun>.md` — e.g., `dependency-analyst.md`, `export-scanner.md`
- **Convention**: Use a consistent prefix for agents tied to the initiative (e.g. `<slug>-`)
- **Location**: `<agent-root>/agents/`

---

## How Parent Skills Invoke Sub-agents

When you document a skill that uses this sub-agent, include the dispatch block:

```markdown
**Sub-agent dispatch:** dispatch the `<name>` sub-agent with this prompt:

> "[Specific instruction to the sub-agent. Include variable placeholders like {area} or
>
> > {name}. State what to scan, what to return, and in what format.]"

SA-N runs in parallel with [other work] — results available before Phase N+1.
```

---

## Before You Write — Check Existing Sub-agents

List the contents of `<agent-root>/agents/` and read each existing agent file's
frontmatter (`name`, `description`) to assess overlap.

If the new sub-agent overlaps with an existing one, consider whether the existing one can be
extended (via its prompt instructions) rather than creating a new agent.

---

## Quality Checklist

Confirm each item. If a check fails, apply the resolution.

- [ ] `name` matches filename (without `.md` extension). _If not:_ rename the file or the `name` field to match.
- [ ] Description says exactly what the agent receives and returns. _If not:_ rewrite to specify input parameters and output structure.
- [ ] `tools` list is minimal — only what's required for the task. _If not:_ remove unnecessary tool grants; prefer `read` over `*`.
- [ ] Body has explicit return format (structured data preferred). _If not:_ add an "Output format" section with the exact structure.
- [ ] `READ-ONLY` constraint stated if the agent must not write files. _If not:_ add "READ-ONLY — never modify files" to the Constraints section.
- [ ] **Analysis target and output are code-relevant** — scans code artifacts and returns actionable findings. _If not:_ remove organizational-only outputs; keep only what a parent skill can act on programmatically.
- [ ] No overlap with existing sub-agents without justification. _If not:_ extend the existing agent's prompt instructions instead of creating a new one.
- [ ] Invocation block documented for each parent skill that uses this agent. _If not:_ add a dispatch block showing the exact prompt and expected return format.
