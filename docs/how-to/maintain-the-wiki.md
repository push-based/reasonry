# Maintain the wiki

The wiki is a set of readable pages that the agent writes from the documents. A page combines
several documents into one answer, and names the documents that it comes from. The documents
settle what is true, and the wiki helps a reader find it.

The wiki changes only when you ask. If a document changes, the wiki stays as it is, and the
engine's check warns about each page that is out of date. All four tasks in this guide use the
`maintain-knowledge` skill.

## Generate the pages for an initiative

Generate the pages the first time, and after a large change to the initiative.

1. Run the skill with the initiative:

   ```text
   /wikiphant:maintain-knowledge generate INITIATIVE
   ```

2. Read the page plan. Each line is one page, with its type, the question that the page answers,
   and its sources. A page is a rule, a guide, a context page, or the initiative's overview. The
   following plan is for the knowledge base from the
   [tutorial](../tutorials/first-knowledge-base.md), with some columns left out:

   ```markdown
   ### Page Plan — team-tooling

   | # | Page Path | Type | Reader Question | Canonical Sources |
   | --- | --- | --- | --- | --- |
   | 1 | `wiki/team-tooling/overview.md` | initiative | Where does the team-tooling initiative stand, and where do I start? | team-tooling/CHARTER, DEC-TT-0001 |
   | 2 | `wiki/team-tooling/rules/code-review-turnaround.md` | rule | What does the team require for pull-request review turnaround, and what's still open about it? | DEC-TT-0001 |
   ```

   The plan also lists the pages that the agent decided against, with the reason for each one.

3. Approve the plan, strike pages, or change them. The agent writes nothing before your answer.

The agent writes the pages to `wiki/INITIATIVE/`, and validates the knowledge base.

To add one page, name its subject, or pass a page candidate from a review pass:

```text
/wikiphant:maintain-knowledge generate one page in INITIATIVE: SUBJECT
```

## Refresh stale pages

A page is out of date in two cases: a source changed after the page was written, or the page cites a
document that was superseded or rejected. The check counts each case as a warning in its `xrefs`
line. To list the warnings, run `npx -y @push-based/wikiphant@1 validate --target=xrefs`. For the
wording of each warning, see [The check warns about stale wiki
pages](troubleshoot.md#the-check-warns-about-stale-wiki-pages).

1. Run the skill. With no target, the agent takes every page that the engine warns about. To narrow
   the run, name a page's path, a source ID, or a page type:

   ```text
   /wikiphant:maintain-knowledge refresh INITIATIVE
   ```

2. Read the plan. For each page, the plan says which sources changed, whether the page's main point
   still holds, and which sections the agent rewrites.
3. Approve the plan. The agent rewrites the pages and validates the knowledge base. The warnings for
   those pages are gone.

## Remove a page

Ask the agent to remove the page by its path. The agent lists every page and document that links
to the page, proposes the cleanup as one plan, and deletes the page after you approve:

```text
/wikiphant:maintain-knowledge remove PAGE_PATH
```

## Export a bundle

Export a bundle for a consumer that can't connect to the `wikiphant-keeper` server, such as a tool
that reads Open Knowledge Format (OKF) files. A consumer that can connect needs no export: see
[Connect a consumer repository](connect-a-consumer-repository.md).

1. Ask for the export, and name the topic, the consumer, and the initiative:

   ```text
   /wikiphant:maintain-knowledge export TOPIC for CONSUMER from INITIATIVE
   ```

2. Review the list of concepts. Each concept comes with the pages and documents that feed it, and
   the list says what the agent leaves out. Draft decisions and open questions stay out unless you
   add one.
3. Approve the list. The agent writes nothing outside the list.

The agent writes the bundle to `output/okf/CONSUMER-YYYY-MM/`. The bundle is derived from the
knowledge base. If the knowledge base changes, export the bundle again, and don't edit it by hand.

## How the agent keeps a page true to its sources

The agent decides which documents can feed a page, and derives a stale page again instead of
patching it. For those rules and the reasons for them, see
[The wiki: pages that the agent derives from the documents](../explanation/what-the-agent-does.md#the-wiki-pages-that-the-agent-derives-from-the-documents).
