# Mode: remove

Delete a wiki page and clean what links to it. Use when a page is obsolete, merged, duplicated, or out of scope.

## 1. Identify and verify the page

User provides wiki page path(s). Verify the files exist.

## 2. Find every reference

Call `find_references` with the page's ID: its `id`, or `wiki/` and its path without `.md`, such
as `wiki/<initiative>/caching`. It lists every wiki page and source document that links to the page or
names its ID. It doesn't scan `output/`, so search that folder for the filename, such as
`grep -rn "caching.md" output/`, and keep each hit whose link resolves to the page.

A hit outside `wiki/` goes in the plan as a note for the person: this mode changes only wiki pages.

## 3. Classify the cleanup actions

| Reference Type                       | Action                                                      |
| ------------------------------------ | ----------------------------------------------------------- |
| Wiki page links → alternative exists | Replace link with alternative page                          |
| Wiki page links → no alternative     | Replace with direct source doc link, or remove the sentence |

## 4. Agree the plan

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

## 5. Apply

1. Clean every reference **before** deleting the page.
2. Delete the page file.
3. Run `rebuild_graph`, which rewrites the folder's `index.md` without the page, then `validate`,
   as "Finish with" in [SKILL.md](../SKILL.md) defines.
4. Done means `validate` reports no `broken_body_link` that points at the removed page inside `wiki/`.

## Returns

| Field | Value |
| --- | --- |
| Pages | Each removed page, with its disposition and replacement path from the plan |
| References | Each link redirected or removed, and each hit outside `wiki/` left for the person |
| Validation | The `validate` result and the result of the repeated search |

The disposition lives in this result: there is no log or catalog to write it to.
