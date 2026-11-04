# Mode: Remove

Delete a wiki page and clean what links to it. Use when a page is obsolete, merged, duplicated, or out of scope.

## Step 1: Identify & Verify

User provides wiki page path(s). Verify the files exist.

## Step 2: Find All References

Call `find_references` with `id: "<page-filename>"` to find all incoming references.

This finds the wiki pages and documents that link to the page.

## Step 3: Classify Cleanup Actions

| Reference Type                       | Action                                                      |
| ------------------------------------ | ----------------------------------------------------------- |
| Wiki page links → alternative exists | Replace link with alternative page                          |
| Wiki page links → no alternative     | Replace with direct source doc link, or remove the sentence |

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

Present the plan as one batch ([conversation.md](../../maintain-source/references/conversation.md))
and wait for the answer.

## Step 5: Apply & Finalize

1. Clean every reference **before** deleting the page.
2. Delete the page file.
3. Run `rebuild_graph`, then `validate`. Done means no dangling references.
