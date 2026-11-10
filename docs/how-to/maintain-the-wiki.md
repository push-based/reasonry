# Maintain the wiki

The wiki is a set of readable pages that the agent writes from the source documents. A page
combines several documents into one answer and names the documents that it rests on. The source
documents settle what is true, and the wiki helps a reader find it.

The wiki changes only when you ask. A change to a source document doesn't touch the wiki: the
engine warns about the pages that fell behind. All four tasks in this guide use the
`maintain-knowledge` skill.

## Generate the pages for an initiative

Use this the first time, and after a large change to the initiative.

1. Run the skill with the initiative:

   ```text
   /kb-kit:maintain-knowledge generate INITIATIVE
   ```

2. Read the page plan. The agent reads the binding and provisional documents, groups them by
   subject, and proposes pages. Each page has one of four types: a rule, a guide, a context page,
   or the initiative's overview. Retired and rejected documents never feed a page.
3. Approve the plan, strike pages, or change them. The agent writes nothing before your answer.

The agent writes the pages to `wiki/INITIATIVE/`, checks each page against its sources, rebuilds
the graph, and validates the workspace.

To add one page, name its subject, or pass a page candidate from a review pass:

```text
/kb-kit:maintain-knowledge generate one page in INITIATIVE: SUBJECT
```

## Refresh stale pages

`docs-mcp check` reports a page that fell behind with one of two warnings: `wiki_page_stale` when
a source changed after the page was generated, and `wiki_source_drift` when a page cites a source
that was superseded or rejected.

1. Run the skill. With no target, the agent takes every page that the engine warns about. To
   narrow the run, name a page path, a source ID, or a page type:

   ```text
   /kb-kit:maintain-knowledge refresh INITIATIVE
   ```

2. Read the plan. For each page, the agent reads the current sources, follows a superseded source
   to its successor, and checks whether the page's main point still holds. A refresh derives the
   page again. It doesn't only swap the citations.
3. Approve the plan. The agent rewrites the pages and validates the workspace. The warnings for
   those pages are gone.

## Remove a page

Ask the agent to remove the page by its path. The agent finds every page and document that links
to it, proposes the cleanup as one plan, and deletes the page after you approve.

```text
/kb-kit:maintain-knowledge remove PAGE_PATH
```

## Export a bundle

Export a bundle for a consumer that can't connect to the `docs-mcp` server, such as a tool that
reads Open Knowledge Format (OKF) files. A consumer that can connect needs no export: see
[Connect a consumer repository](connect-a-consumer-repository.md).

1. Ask for the export, and name the consumer, the topic, and the initiatives:

   ```text
   /kb-kit:maintain-knowledge export TOPIC for CONSUMER from INITIATIVE
   ```

2. Review the list of concepts. The agent selects the current state of the topic, lists each
   concept with the pages and documents that feed it, and lists what it leaves out. Draft
   decisions and open questions stay out unless you opt one in.
3. Approve the list. The list is binding: the agent writes nothing outside it.

The agent writes the bundle to `output/okf/CONSUMER-YYYY-MM/`. The bundle is derived. When the
knowledge base changes, export the bundle again, and never edit it by hand.
