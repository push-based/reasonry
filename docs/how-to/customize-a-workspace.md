# Customize a workspace

A workspace owns its own values: the document types, the statuses, the required sections, the
wiki page types, the tags, and the rules for agents. You customize a workspace by editing its
files. The engine checks what it reads, and the kb-kit skills take every value from the engine, so
a change needs no change to the skills.

For the meaning of each file and field, see [Workspace](../reference/workspace.md).

## Before you begin

Commit your work first, so that git can undo a change that the engine refuses. After each change
to `docs-mcp.config.json`, confirm that the engine accepts the file. The command prints the
configuration, or the file and the field that are wrong:

```bash
npx -y @docs-mcp/cli@3 compile
```

Then run the check, because a change to the configuration can make existing documents invalid:

```bash
npx -y @docs-mcp/cli@3 check
```

Restart the `docs-mcp` server in your harness after a change to the configuration.

## Change the statuses of a type

Each type in the `types` object of `docs-mcp.config.json` has a `statuses` list. Each status has a
`name` and a `live` flag. A live status is one that a reader acts on.

1. Add, rename, or reorder the entries in the type's `statuses` list. For example, this entry adds
   a status for a decision that the team paused:

   ```json
   { "name": "on-hold", "live": true }
   ```

2. Keep the first entry as the status that a document starts in. For decisions and open
   questions, the first status is the provisional one: a document in it binds nobody.
3. Keep the names that the engine acts on: `superseded` for the `adr` and `evidence` types, and
   `resolved` for the `report` type. The engine refuses a configuration without them.
4. If you renamed or removed a status, change the `status` field of every document that used it.
   The check reports each of those documents with an `Invalid status` error.

## Change the sections that a type requires

A type's `template` object lists the second-level headings that the body of a document carries.
The engine reports a document that departs from the template with a warning, never an error.

Edit these fields of the template:

- `required`: The headings that every document of the type must carry.
- `optional`: The headings that a document can carry.
- `aliases`: Other spellings of a heading, each mapped to the name in `required` or `optional`.
- `flagUnknown`: Whether a heading outside those lists draws a warning. The preset sets it to
  `true` for decisions and open questions and to `false` for evidence.
- `maxLines`: The largest number of lines in a document.
- `summaryMaxSentences`: The largest number of sentences in the `summary` field.
- `noQuestionsIn`: The sections that must not contain a question, such as the Decision section.

After you add a required heading, the check lists each existing document that lacks it. Add the
section to those documents, or accept the warnings.

## Add a document type

The engine requires four types, whose names are fixed: `adr`, `rfc`, `evidence`, and `report`. A
workspace can add types of its own, such as a runbook.

1. Add an entry to the `types` object. The key is the value that documents carry in `doc_type`:

   ```json
   "runbook": {
     "label": "Runbook",
     "id": { "start": "RUNBOOK", "form": "named" },
     "folder": "runbooks",
     "statuses": [
       { "name": "active", "live": true },
       { "name": "superseded", "live": false }
     ]
   }
   ```

2. Choose the form of the type's IDs in `id.form`:
   - `numbered`: `START-PREFIX-0001`, with the initiative's prefix and the next free number.
   - `named`: `START-NAME`, such as `RUNBOOK-DEPLOY`, unique inside one initiative.
   - `fixed`: `START` alone, one document for each initiative.
3. Set `folder` to the type's folder inside an initiative. Every type except `report` needs one.
4. Optional: Add a `template` object with the sections that the type requires.

To create a document of the type, ask the agent, or use the `upsert` command: see
[The upsert request](../reference/commands-and-tools.md#the-upsert-request). The kb-kit skills
carry writing guidance for decisions, open questions, evidence, and an initiative's plan and
context files. For a type of your own, put the guidance in the workspace's `AGENTS.md` file.

## Add a wiki page type

The `wiki.types` object lists the types of wiki page. Each type has an `intent`, which says what a
reader does with the page, and either a `folder` inside the initiative's wiki folder or a `file`
name for a single page.

Add an entry for the type:

```json
"faq": { "folder": "faq", "intent": "answer" }
```

The `maintain-knowledge` skill has editorial guidance for the four types of the preset only. When
you ask for a page of your own type, tell the agent what the page is for and how to structure it,
or put that guidance in the workspace's `AGENTS.md` file.

## Change an initiative's tags and recommended fields

Each initiative's `initiative.json` file holds its tag list and the fields that it recommends.

- To add a tag, add it to the `tags` list in the form `facet/value`, such as `topic/billing`. The
  check reports a document whose tag isn't in the list with an error.
- To separate checked knowledge from unchecked input, add tags that start with `provenance/`.
  After the list has one, the check warns about each decision, open question, and piece of
  evidence without a `provenance/` tag, and the `search` tool can filter on it.
- To make the check warn about a missing frontmatter field, add the field's name to the
  `recommends` list. The preset recommends `summary`.

Don't change the `prefix` after the initiative has its first numbered document: every ID carries
it.

## Change the template for initiatives

The `templates/initiative/` folder is the skeleton that the engine copies when it creates an
initiative. Edit its files to change what every later initiative starts with, such as the
charter's headings or the default `recommends` list. The engine fills these placeholders:
`{{name}}`, `{{prefix}}`, `{{slug}}`, `{{domain}}`, and `{{date}}`.

A change to the template doesn't reach the initiatives that exist.

## Change the rules for agents

The workspace's `AGENTS.md` file holds the rules that every agent follows:

- To change how documents are written, edit the section "When you write". The skills apply that
  section to every sentence that they write.
- To add a rule for the whole workspace, add it under "Local rules".
- To add a rule for one initiative, write it in that initiative's own `AGENTS.md` file. For that
  initiative, it overrides the workspace's rule.

## Add checks that the configuration can't express

For a rule about the content of a document, such as a field that one initiative requires, add a
hook module to the initiative: see [Add a hook to an initiative](add-a-hook-to-an-initiative.md).

## Keep customizations through an engine upgrade

Your values stay in your files, and an engine release doesn't change them silently. When a later
major version changes the shape of the configuration, `docs-mcp migrate` converts your file and
asks about anything that it can't convert: see
[Migrate a knowledge base to docs-mcp 3](migrate-a-knowledge-base.md). A change to the preset in a
later release doesn't reach a workspace that exists. Compare your files with the preset if you
want its later values.
