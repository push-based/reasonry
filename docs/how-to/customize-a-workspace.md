# Customize a workspace

A workspace holds its own values in its own files: the document types, the statuses, the required
sections, the wiki page types, the tags, and the rules for agents. To change a value, edit the file
that holds it. The skills need no change, because they read these values from the engine each time
they run.

For the meaning of each file and field, see [Workspace](../reference/workspace.md).

## Before you begin

Commit your work, so that git can undo a change that the engine refuses.

## Check each change

After each change to the `wikiphant.config.json` file, do the following:

1. Confirm that the engine accepts the file:

   ```bash
   npx -y @push-based/wikiphant@1 compile
   ```

   The command prints the configuration as JSON. If the file has an error, the command prints the
   field and the reason instead. The following output comes from a status entry with `lve` in
   place of `live`:

   ```text
   wikiphant: /path/to/team-kb/wikiphant.config.json is invalid:
     types.decision.statuses.0.live: Invalid input: expected boolean, received undefined
     types.decision.statuses.0.lve: Unrecognized key: "lve"
   ```

2. Run the check, because a change to the configuration can make existing documents invalid:

   ```bash
   npx -y @push-based/wikiphant@1 check
   ```

3. Restart the `wikiphant-keeper` server in your AI coding tool. A server that is running keeps the
   configuration that it read at startup.

A change to an `initiative.json` file or to the `templates/` folder needs no restart, because the
server reads those files each time that it uses them. After a change to an `initiative.json` file,
run the check.

## Change the statuses of a type

Each type in the `types` object of `wikiphant.config.json` has a `statuses` list. Each status has a
`name` and a `live` flag.

1. Add, rename, or reorder the entries in the type's `statuses` list. For example, this entry adds
   a status for a decision that the team paused:

   ```json
   { "name": "on-hold", "live": false }
   ```

   Set `live` to `true` if readers act on a document in the status. Set `live` to `false` if the
   status retires the document: search then ranks the document lower, and the validation warns
   about each link to it from a live document.

2. Keep the first entry as the status that a document starts in. For a decision or an open
   question, a document in the first status is provisional: nobody has to follow it.
3. Keep the 2 names that the engine depends on: `superseded` for the `decision` and `evidence`
   types, and `resolved` for the `report` type. Without one of them, `compile` refuses the file:

   ```text
   wikiphant: /path/to/team-kb/wikiphant.config.json is invalid:
     types.decision.statuses: Expected a "superseded" status: the engine reads it for successors, banners, and stale links
   ```

4. If you renamed or removed a status, change the `status` field of every document that used it.
   The check lists each of those documents. The following output, shortened, comes from a
   workspace that renamed `accepted` to `approved`:

   ```text
   source errors:
     - DEC-TT-0001: Invalid status "accepted" (expected: draft, approved, rejected, superseded)

   FAILED — 1 error(s), 0 warning(s)
   ```

## Change the sections that a type requires

A type's `template` object lists the second-level headings in the body of a document. The
following template is the one for decisions in the engine's preset:

```json
"template": {
  "required": ["Context", "Decision", "Consequences", "Alternatives Considered"],
  "optional": ["Open Questions", "Links", "Challenge"],
  "aliases": {},
  "flagUnknown": true,
  "maxLines": 250,
  "summaryMaxSentences": 6,
  "noQuestionsIn": ["Decision"]
}
```

Edit the template for the change that you want:

- To require a section, add its heading to `required`.
- To allow a section, add its heading to `optional`.
- To accept another spelling of a heading, add the spelling to `aliases`, with the name in
  `required` or `optional` as its value: `"Background": "Context"`.
- To allow every heading, set `flagUnknown` to `false`. The preset sets it to `true` for decisions
  and open questions, and to `false` for evidence.
- To change the limit on a document's length or on its summary, edit `maxLines` or
  `summaryMaxSentences`.

For every field of a template, see
[The workspace's configuration](../reference/workspace.md#the-workspaces-configuration).

A document that doesn't match its template gets a warning, never an error. The check counts the
warnings and doesn't list them. To list them after you add a required heading, validate the source
documents:

```bash
npx -y @push-based/wikiphant@1 validate --target=source
```

The following output, shortened, comes from a workspace that added `Rollback` to the required
headings of decisions:

```text
## Source Issues
- **source/initiatives/team-tooling/decisions/DEC-TT-0001-first-review-within-1-working-day.md**: ⚠️ Template: missing required section "## Rollback"
```

Add the section to each listed document, or accept the warnings.

## Add a document type

The engine requires 4 types, whose names are fixed: `decision`, `question`, `evidence`, and
`report`. A workspace can add types of its own, such as a runbook.

1. Add an entry to the `types` object. The key is the value of the `doc_type` field in each
   document of the type:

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
4. Optional: Add a `template` object with the sections that the type requires. A template needs
   all 5 of the `required`, `optional`, `aliases`, `flagUnknown`, and `noQuestionsIn` fields. A
   list can be empty.

To create a document of the type, ask the agent, or use the `upsert` command: see
[The upsert request](../reference/commands-and-tools.md#the-upsert-request). For a type with named
IDs, the request needs the `name` field: `"name": "deploy"` gives the ID `RUNBOOK-DEPLOY` in the
`runbooks/deploy.md` file.

The skills hold writing guidance for decisions, open questions, evidence, and an initiative's plan
and context files. For a type of your own, put the guidance in the workspace's `AGENTS.md` file.

## Add a wiki page type

The `wiki.types` object lists the types of wiki page. Each type has an `intent`, which says what a
reader does with the page, and either a `folder` inside the initiative's wiki folder or a `file`
name for a single page.

Add an entry for the type:

```json
"faq": { "folder": "faq", "intent": "answer" }
```

A page of this type has `type: faq` in its frontmatter and belongs in the `wiki/SLUG/faq/` folder,
where `SLUG` is the initiative's folder name. The validation reports a page of the type in a
folder with another name as an error.

The `maintain-knowledge` skill has editorial guidance for the 4 types of the preset only. When
you ask for a page of your own type, tell the agent what the page is for and how to structure it,
or put that guidance in the workspace's `AGENTS.md` file. Without that guidance, the agent
structures the page like a page of the `context` type.

## Change an initiative's tags and recommended fields

Each initiative's `initiative.json` file holds its tag list and the fields that it recommends. The
engine checks both for decisions, open questions, and evidence only. Edit the file for the change
that you want:

- To add a tag, add it to the `tags` list in the form `facet/value`, such as `topic/billing`. If a
  document has a tag that isn't in the list, the check reports an `Invalid tag` error. If the list
  is empty, the check accepts every tag.
- To separate checked knowledge from unchecked input, add tags that start with `provenance/`.
  After the list has one, the validation warns about each document without a `provenance/` tag,
  and the `search` tool can filter on the tag.
- To make the validation warn about a missing frontmatter field, add the field's name to the
  `recommends` list. The preset recommends `summary`.

Don't change the `prefix` after the initiative has its first numbered document: every ID contains
it.

## Change the template for initiatives

The `templates/initiative/` folder is the skeleton that the engine copies when it creates an
initiative. Edit its files to change what each later initiative starts with, such as the charter's
headings or the `recommends` list. The engine fills these placeholders: `{{name}}`, `{{prefix}}`,
`{{slug}}`, `{{domain}}`, and `{{date}}`.

A change to the template doesn't change the initiatives that exist.

## Change the rules for agents

The workspace's `AGENTS.md` file holds the rules that every agent follows:

- To change how the agent writes documents, edit the section "When you write". The skills apply
  that section to every sentence that they write.
- To add a rule for the whole workspace, add it under "Local rules".
- To add a rule for one initiative, write it in that initiative's own `AGENTS.md` file. For that
  initiative, it overrides the workspace's rule.

## Add checks that the configuration can't express

For a rule about the content of a document, such as a field that one initiative requires, add a
hook module to the initiative: see [Add a hook to an initiative](add-a-hook-to-an-initiative.md).

## Keep customizations through an engine upgrade

Your values stay in your files, and an engine release doesn't change them. If a major version
changes the shape of the configuration, `wikiphant migrate` converts your file and asks about
anything that it can't convert: see
[The wikiphant command](../reference/commands-and-tools.md#the-wikiphant-command).

A change to the preset in a later release doesn't reach a workspace that exists. To get the
preset's later values, compare your files with the preset. To get a copy of the preset, run
`npx -y @push-based/wikiphant@1 init` in an empty folder.
