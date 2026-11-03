# Mode: Author Tool Integration

Tool integrations bundle MCP tools + rules knowledge + optional hooks into a unified capability that
activates dynamically based on keyword matching. They solve context overload from pre-loading
all MCP tools upfront. (Some agent frameworks call these "powers", "plugins", or "tool bundles".)

---

## When to Use a Tool Integration (vs Other Types)

| A tool integration is right when…                       | Consider a Skill instead when…             |
| ------------------------------------------------------- | ------------------------------------------ |
| Requires access to an external API via MCP server       | No external tool integration needed        |
| Capability is domain-specific and only needed sometimes | Capability is triggered by user explicitly |
| Works best with associated rules knowledge              | No persistent context needed               |
| Multiple related tools are bundled together             | Single focused workflow                    |

---

## File Structure

```
<agent-root>/tools/<name>/
├── <name>.md       ← Required — manifest: metadata, onboarding, capabilities description
├── mcp.json        ← Required — MCP server configuration
└── rules/          ← Optional — tool-scoped rules files (always active when the tool is)
    └── <topic>.md
```

The manifest is structured markdown. Add YAML frontmatter only if your agent framework needs it;
otherwise capture the same fields as a markdown header.

---

## Manifest Format

```yaml
---
name: <name>
displayName: "<Human-readable name>"
description: "<What it enables. What the agent can do. One or two sentences.>"
keywords:
  - <keyword> # Trigger word(s) — what user says to activate this integration
  - <keyword>
---
```

### Manifest Body

```markdown
# [Tool Integration Display Name]

[What this integration unlocks — tools available + knowledge it brings]

## Onboarding

[First-time setup steps if required — API keys, auth, config]  
[State "No setup required" if none]

## Capabilities

When this integration is active, the agent can:

- [Specific action using the MCP tools]
- [Specific action using the MCP tools]
- [What it reads / what it creates / what it inspects]

## Rules Files

- `rules/<file>.md` — [What knowledge/rules it provides when active]
```

---

## mcp.json Format

```json
{
  "mcpServers": {
    "<server-name>": {
      "command": "npx",
      "args": ["-y", "@<package>/<server>"],
      "env": {
        "API_KEY": "${<ENV_VAR_NAME>}"
      }
    }
  }
}
```

- Use environment variable references (`${VAR_NAME}`) for secrets — never hardcode credentials
- Use `npx -y` for npm-distributed MCP servers
- Name the server key to match the integration name (lowercase, no spaces)

---

## Keyword Strategy

Keywords trigger activation when the user mentions them in conversation. Choose keywords that:

1. **Name the external tool**: the issue tracker, version-control host, CI system, etc.
2. **Describe the action**: "open issue", "check build status", "sync docs"
3. **Use initiative-specific phrases**: the initiative's own domain terms for the workflow

Aim for 4–8 keywords covering the most likely phrases. More keywords = more activation surface.

---

## Rules Files Inside Tool Integrations

Tool-scoped rules files in `rules/` are **always active when the integration is active**. They
follow all the same conventions as regular rules files (see `mode-steering.md`), but:

- Their activation mode should be `always` (the integration's activation already scopes them)
- They contain workflow guidance specific to using the MCP integration with the initiative's conventions
- Example: an issue-tracker integration's rules might explain how the initiative's ID prefixes map to issue labels

---

## Example Tool Integration Ideas

Candidate integrations depend on the initiative's toolchain. Common patterns:

| Integration    | MCP Server                            | What it enables                                |
| -------------- | ------------------------------------- | ---------------------------------------------- |
| Issue tracker  | e.g. `@modelcontextprotocol/server-github` | Read/create issues linked to decisions    |
| Version control| Custom/REST                           | Read source docs, PRs, and history             |
| CI system      | Custom/REST                           | Query build status, pipelines, artifacts       |
| Monorepo graph | Custom                                | Query the dependency graph, impacted packages  |

These are suggestions — source actual capability claims from the relevant MCP server docs before
encoding them in the manifest.

---

## Naming and Location

- **Folder name**: Descriptive slug — e.g., `issue-tracker`, `version-control`, `ci-status`
- **Location**: `<agent-root>/tools/`
- **`name` field**: Match folder name

---

## Quality Checklist

Confirm each item. If a check fails, apply the resolution.

- [ ] `keywords` cover the natural phrases a developer would use. _If not:_ add 4–8 keywords mixing tool names, action verbs, and initiative-specific phrases.
- [ ] `mcp.json` uses environment variable references for any secrets. _If not:_ replace hardcoded values with `${ENV_VAR_NAME}` references.
- [ ] `mcp.json` configuration verified against the MCP server's actual docs. _If not:_ read the MCP server's README and correct the config before finalising.
- [ ] Manifest body describes specific actions the agent can take (not vague). _If not:_ rewrite capabilities as concrete verb-object pairs (e.g. "read open issues for a milestone").
- [ ] Rules files (if any) follow the rules mode quality checklist. _If not:_ run the rules checklist on each `rules/*.md` file and fix violations.
- [ ] `name` matches folder name. _If not:_ rename the folder or the `name` field to match.
- [ ] No hardcoded credentials in any file. _If not:_ move credentials to environment variables and document in the Onboarding section.
