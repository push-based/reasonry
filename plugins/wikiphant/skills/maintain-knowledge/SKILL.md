---
name: maintain-knowledge
description: "Maintain the synthesis layer: wiki pages that combine source documents into topic pages, stored as Open Knowledge Format v0.3 concepts. Four modes: generate (plan and write pages for an initiative, or one page), refresh (re-derive pages that validate reports as stale), remove (delete a page and clean its links), and export (a topic-scoped OKF bundle in output/okf/ for a consumer outside the Wikiphant Keeper server). Use when building or rebuilding the wiki, when validate warns that a page fell behind its sources, when deleting a page, or on an explicit request to export a knowledge bundle. NOT FOR: writing or changing source documents (use maintain-source); importing an external OKF bundle (route it through maintain-source intake); a health pass over the whole corpus (use sweep-corpus)."
argument-hint: "Mode (generate / refresh / remove / export), an initiative slug, and a target: a page path, a source ID, or an export topic and consumer"
---

# Maintain knowledge

The wiki is a derived layer: each page synthesizes several source documents into one answer to a
reader's question. Pages are OKF v0.3 concepts, so the same pages serve agents through the Wikiphant
server and, exported, consumers outside it. The wiki changes on request only. A change in `source/`
doesn't trigger it; `validate` warns about the pages that fell behind.

## Before you start

1. Call `get_skill` with `corpus-maintenance`, and read the workspace's and the initiative's
   `AGENTS.md`: they hold the local rules and "When you write".
2. Call `get_config`. Each source type's statuses carry the `live` flag the wiki filters on.
3. Read [editorial-framework.md](./references/editorial-framework.md). It governs every page:
   which sources count, when a page deserves to exist, the page structure, and the citation rules.

## Modes

| Mode | Use it for | Reference |
| --- | --- | --- |
| **generate** | Plan and write the pages for an initiative, the first time or after a major change | [mode-generate.md](./references/mode-generate.md) |
| **generate, one page** | Add one page: a candidate from `sweep-corpus` or a person's request | [mode-generate.md § One page](./references/mode-generate.md#one-page) |
| **refresh** | Re-derive pages that `validate` reports as stale, or pages that cite a given source | [mode-refresh.md](./references/mode-refresh.md) |
| **remove** | Delete a page and clean what links to it | [mode-remove.md](./references/mode-remove.md) |
| **export** | Ship a topic's pages as an OKF bundle for a named consumer, on explicit request only | [okf-export.md](./references/okf-export.md) |

## Rules for every mode

- **Page frontmatter** is an OKF concept: `type`, `title`, `description`, `sources` as
  `{ id, resource }` entries with `resource` the source file's path from the page's folder, and
  `generated: { at, by }` with `at` as a date-time with an offset, such as `2026-11-04T10:00:00Z`.
  `validate` checks the fields, that each source ID exists, and that each `resource` names a file.
  `type` is a short name for the kind of knowledge on the page, such as `Standard` or `Guide`: OKF
  has no list of types, and a page has no intent. `title` is the page's name for a person to read.
  `description` is 1-2 sentences on what the page covers: `list_documents`, `search`, and the
  folder's `index.md` show it, so agents choose pages by it.
- **A page lives in its initiative's folder**, `wiki/<initiative>/`, and the folder is the page's
  initiative. Folders below it group pages by topic, never by type.
- **Scope to one initiative.** Pass `initiative` to `list_documents`, `search`, and `query_graph`.
  A page cites documents of its own initiative. If a cross-reference to another initiative is
  necessary, the plan says why.
- **`sources` is the page's source contract.** Every ID the body cites is in `sources`, and every
  entry in `sources` feeds the page.
- **Plans go to the person as one batch** ([conversation.md](../maintain-source/references/conversation.md)).
  Write nothing before the answer.
- **Finish with** `rebuild_graph`, then `validate`. Done means no errors, and no wiki warning for
  the pages you touched: no stale page (`wiki_page_stale`), no source drift (`wiki_source_drift`),
  no source ID that isn't found, no `resource` that isn't found, and no `index.md` that fell behind
  its folder's pages.
- **The `index.md` files belong to the engine.** `rebuild_graph` writes one in every folder of the
  wiki from the pages' `type`, `title`, and `description`, and removes the one of a folder that
  lost its pages. Never edit one. The frontmatter of `wiki/index.md` declares `okf_version` and
  stays as it is. There is no log to append: git records each change.
