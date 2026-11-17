# Add a hook to an initiative

A hook is a JavaScript module that adds one initiative's own rules to the engine's checks. Use a
hook for a rule that the configuration can't express, such as a field that every decision of the
initiative must have. For changes that need no code, see
[Customize a workspace](customize-a-workspace.md).

A hook module can hold 3 functions for each document type:

- `validate` checks a document's frontmatter and reports errors and warnings.
- `parse` reads structured data out of a document's body. The engine stores the result on the
  document's node in the graph.
- `format` renders structured data as a document's body. The `upsert` command and the
  `upsert_document` tool call it when a request has a `data` field, and refuse the write unless
  `parse` returns the same data.

**Caution:** A hook is code that runs on the machine of everyone who maintains the knowledge base.
Review a change to a hook the way that you review code.

## Add a validation hook

This example makes the check fail for a decision that names no reviewing team.

1. In the initiative's folder, create the `hooks/index.mjs` file. The default export has one entry
   for each document type, under the type's name in the configuration:

   ```js
   export default {
     decision: {
       validate: (frontmatter) =>
         frontmatter.reviewers?.length
           ? []
           : [
               {
                 severity: "error",
                 message: "A decision names at least one reviewing team",
                 field: "reviewers",
               },
             ],
     },
   };
   ```

2. Name the module in the initiative's `initiative.json` file. The path is relative to the
   initiative's folder:

   ```json
   "hooks": "hooks/index.mjs"
   ```

3. Run the check:

   ```bash
   npx -y @push-based/wikiphant@1 check
   ```

   Each document that breaks the rule appears as an error that contains `hook validate`. The
   following output, shortened, comes from a workspace with one draft decision that names no
   reviewers:

   ```text
   source errors:
     - DEC-TT-0002: hook validate (decision): reviewers: A decision names at least one reviewing team
   ```

4. Fix each document that the check lists.
5. If the `graph.json` file is in git, rebuild the graph. The graph records the hook module, and
   the check reports the graph as `tracked, stale` until you rebuild it:

   ```bash
   npx -y @push-based/wikiphant@1 graph build
   ```

   The command confirms that it loaded the module:

   ```text
   ✅ Graph rebuilt: 6 nodes, 7 edges. Graph schema v2.
   Hook modules loaded for: team-tooling. An edited module is re-imported on the next rebuild; a helper file it imports needs a server restart.
   ```

   While a document breaks the rule, the command stops with the same `hook validate` error.

6. Commit the module, the manifest, and the `graph.json` file together.

## Rules for a hook module

The engine loads a module only if it meets these rules. The check reports a module that breaks one
as an error on the initiative:

- The module is a file inside the initiative's folder.
- Git can commit the file: it isn't ignored or excluded.
- The default export is an object with one entry for each document type. An entry for a type that
  the configuration doesn't have gets a warning.

A `validate` hook is one of two things:

- A function that takes the frontmatter and a context object, and returns a list of issues. Each
  issue has a `severity` of `error` or `warning`, a `message`, and an optional `field`.
- A schema object with a `safeParse` method, such as a Zod schema. Each issue that the schema
  reports becomes an error.

The hooks are synchronous. They receive a frozen copy of the frontmatter, so a hook can't change
what the engine reads. The context object has the document's `docType`, `id`, `path`, and
`initiative`, the `workspaceRoot`, and the document's `attachments`.

## Where a hook runs

A hook runs on the maintainers' side only, wherever the engine validates documents or builds the
graph:

- The `check`, `validate`, `graph build`, `upsert`, and `viz` commands of `wikiphant`.
- The `validate`, `rebuild_graph`, and `upsert_document` tools of the Keeper server.

An error from a `validate` hook fails the check and stops the graph build until you fix the
document.

The Reader server never loads a hook, so a consumer's agent doesn't run the module.

The Keeper server loads an edited module again without a restart. If the module imports helper
files of its own, restart the server after you edit a helper.

## Attach data to a document

A hook often checks data that belongs to a document. A document names such files and links in its
`attachments` field:

```yaml
attachments:
  - ../attachments/measurements.json
  - { url: https://example.com/records/442, key: record-442, name: Record 442 }
```

A path is relative to the document, and the file must stay inside the initiative's folder. A URL
entry needs a `key`. The engine parses a local JSON file of up to 1 MB and gives the hook its
content. Every other file and every URL is a link only: the engine never opens a URL. A JSON file
of more than 1 MB is an error, unless its entry sets `load: lazy`, such as
`- { path: ../attachments/export.json, load: lazy }`. The engine then treats the file as a link.

The hook reads the attachments from the `attachments` field of the context object, under the
filename or the entry's `key`. For the preceding example, the field holds the following records.
The `data` field is the content of the `measurements.json` file:

```json
"attachments": {
  "measurements.json": {
    "kind": "file",
    "path": "source/initiatives/team-tooling/attachments/measurements.json",
    "media_type": "application/json",
    "bytes": 47,
    "load": "eager",
    "data": {
      "pull_requests": 40,
      "median_wait_hours": 26
    }
  },
  "record-442": {
    "kind": "url",
    "url": "https://example.com/records/442",
    "name": "Record 442",
    "media_type": "application/octet-stream",
    "load": "lazy"
  }
}
```
