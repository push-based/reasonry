# Reference Hygiene

What happens to the references pointing at a document after it moves, retires, or is deleted. The
canonical procedure — `transition`, `consolidate`, `remove` and `lint` all work from here rather than
each restating the scan.

| Caller | Runs it |
| --- | --- |
| `transition` | after a supersede or archive |
| `consolidate` | after each retirement in the group |
| `remove` | before deleting, since a deletion leaves no successor to repoint at |
| `lint` | when `validate --target xrefs` reports broken or stale references |

A retirement leaves a successor, so the fix is normally to repoint. A deletion leaves nothing, so every
inbound reference must be removed or redirected before the file goes.

## Step 1 — Full Workspace Scan

Search for the target pattern across all files in `source/`. Collect every match with:

- File path and line number
- Full line content
- Reference type: link, frontmatter `links:` field, narrative mention, plain text

Also search for related patterns:

- Directory references (e.g., `old-initiative/`)
- ID prefixes (e.g., `ADR-PROJ-0001` through `ADR-PROJ-0025`)
- Informal mentions (e.g., "Old Initiative", "old-initiative")
- Frontmatter link arrays — the flat `links` list and the top-level `succeeded_by` / `resolves` / `refined_by` fields

## Step 2 — Classify Each Reference

| Category                  | Example                                                    | Action                               |
| ------------------------- | ---------------------------------------------------------- | ------------------------------------ |
| **Active link**           | `[ADR-PROJ-0006](../old-initiative/decisions/ADR-PROJ-0006.md)` | Update path to new location          |
| **Frontmatter reference** | `links: ["ADR-PROJ-0006"]`                                 | Update ID to new ID                  |
| **Narrative mention**     | "As decided in old-initiative's ADR-PROJ-0006..."          | Update name and ID, add context note |
| **Historical context**    | "old-initiative's PoC validated this approach"             | Keep as-is, verify accuracy          |
| **Superseded reference**  | A live doc's `links` points at a superseded doc            | Repoint at the successor — walk `succeeded_by` to the end of the chain, since it records one hop. Leave `succeeded_by` / `resolves` / `refined_by` entries alone; they are meant to point at retired docs |

## Step 3 — Generate Fix Plan

For each reference needing update:

```
File: source/initiatives/<initiative>/context/current-state.md
Line 45: "validated in old-initiative PoC (ADR-PROJ-0006)"
  → "validated in my-initiative PoC (ADR-PROJ-NNNN-title)"
  Type: narrative mention + ID reference
```

## Step 4 — Apply Fixes

Present the full list grouped by file. **Ask for confirmation**, then apply.

## Step 5 — Verify

Re-run the scan to confirm zero remaining stale references (excluding redirect stubs and archived files).

Report:

- Total references found
- References updated
- References kept as-is (historical context)
- References in archived files (no action needed)
- Any remaining unresolved references

Can also verify via MCP tool:

Call `validate` with `target: "xrefs"`.
