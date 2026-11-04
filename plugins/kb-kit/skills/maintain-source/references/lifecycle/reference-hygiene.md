# Reference Hygiene

What happens to the references pointing at a document after it retires or is deleted. Transition and
remove both work from here.

| Caller | Runs it |
| --- | --- |
| `transition` | After each retirement, including those in a consolidation plan |
| `remove` | Before deleting, since a deletion leaves no successor to repoint at |

A retirement leaves a successor, so the fix is normally to repoint. A deletion leaves nothing, so every
inbound reference must be removed or redirected before the file goes.

## Step 1 — Full Workspace Scan

Call `find_references` on the ID, then search the text of `source/` and `output/` for the ID and
the title. Collect every match with:

- File path and line number
- Full line content
- Reference type: link, frontmatter `links:` field, narrative mention, plain text

Also search for related patterns:

- Informal mentions, such as the title without the ID
- Frontmatter link arrays — the flat `links` list and the top-level `succeeded_by` / `resolves` / `refined_by` fields

## Step 2 — Classify Each Reference

| Category                  | Example                                                    | Action                               |
| ------------------------- | ---------------------------------------------------------- | ------------------------------------ |
| **Frontmatter reference** | `links: ["ADR-PROJ-0006"]`                                 | Update ID to new ID                  |
| **Narrative mention**     | "As decided in old-initiative's ADR-PROJ-0006..."          | Update name and ID, add context note |
| **Historical context**    | "old-initiative's PoC validated this approach"             | Keep as-is, verify accuracy          |
| **Superseded reference**  | A live doc's `links` points at a superseded doc            | Repoint at the successor — walk `succeeded_by` to the end of the chain, since it records one hop. Leave `succeeded_by` / `resolves` / `refined_by` entries alone; they are meant to point at retired docs |
| **Retired reference**     | A live doc's `links` points at a rejected ADR or a resolved RFC | Drop it, or repoint at the document that settled the question: a resolved RFC names it in its body or in the ADR's `resolves` |

## Step 3 — Generate Fix Plan

For each reference needing update:

```
File: source/initiatives/<initiative>/context/current-state.md
Line 45: "follows the cache rule in ADR-PROJ-0006"
  → "follows the cache rule in ADR-PROJ-0031"
  Type: narrative mention + ID reference
```

## Step 4 — Apply Fixes

Present the full list grouped by file as one batch ([conversation.md](../conversation.md)), then
apply what the person approves.

## Step 5 — Verify

Re-run the scan to confirm no stale references remain, apart from the succession fields and
retired documents.

Report:

- Total references found
- References updated
- References kept as-is (historical context)
- References in retired documents (no action needed)
- Any remaining unresolved references

Then call `validate`: it reports references that point at missing or retired documents.
