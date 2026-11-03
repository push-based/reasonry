# Mode: Remove

Delete a wiki page with full reference cleanup. Use when a page is obsolete, merged, duplicated, or flagged by lint.

## Step 1: Identify & Verify

User provides wiki page path(s). Verify the files exist.

## Step 2: Find All References

Call `find_references` with `id: "<page-filename>"` to find all incoming references.

This finds: wiki pages linking to this page, `wiki/index.md` entries, source docs referencing it. `wiki/log.md` mentions are informational — no cleanup needed.

## Step 3: Classify Cleanup Actions

| Reference Type                       | Action                                                      |
| ------------------------------------ | ----------------------------------------------------------- |
| Wiki page links → alternative exists | Replace link with alternative page                          |
| Wiki page links → no alternative     | Replace with direct source doc link, or remove the sentence |
| `wiki/index.md` entry                | Remove row                                                  |

## Step 4: Present Plan & Approve

Present reference cleanup table: `File | Line | Current Reference | Action`.

Include impact summary: N refs redirected, M removed.

**Knowledge disposition** (required for each removed page):

| Page          | Disposition                                  | Replacement Path                                                             |
| ------------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
| `<page path>` | obsolete / merged / duplicate / out-of-scope | `<replacement wiki page>` / `<source doc reference>` / intentionally retired |

- **obsolete** — the knowledge is no longer relevant
- **merged** — the knowledge was absorbed into another wiki page (name it)
- **duplicate** — another page already covers this (name it)
- **out-of-scope** — the topic no longer belongs in the wiki

For non-trivial pages (pages with >2 inbound references or >3 sources), the replacement path must identify where readers should go instead.

**STOP. Wait for user approval.**

## Step 5: Apply & Finalize

1. Clean all references **before** deleting the page.
2. Delete the page file.
3. Remove entries from `wiki/index.md`.
4. Append to `wiki/log.md`: `## [YYYY-MM-DD] remove | <page path>` with disposition, replacement path, files edited, links replaced/removed.
5. Validate:
   - Call `validate` with `target: "xrefs"`.
   - Call `validate` with `target: "wiki"`.

   Confirm zero dangling references.
