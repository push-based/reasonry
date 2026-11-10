# Add a hook to an initiative

A hook is a JavaScript module that adds one initiative's own rules to the engine's checks. Use a
hook for a rule that the configuration can't express, such as a field that every decision of the
initiative must carry. For changes that need no code, see
[Customize a workspace](customize-a-workspace.md).

A hook module can hold three functions for each document type:

- `validate` checks a document's frontmatter and reports errors and warnings.
- `parse` reads structured data out of a document's body. The engine stores the result on the
  document's node in the graph.
- `format` renders structured data as a document's body. The `upsert_document` tool calls it when
  a request carries `data`, and refuses the write unless `parse` returns the same data.

**Caution:** A hook is code that runs on the machine of everyone who maintains the knowledge base.
Review a change to a hook the way that you review code.

## Add a validation hook

This example makes the check fail for a decision that names no reviewing team.

1. In the initiative's folder, create the `hooks/index.mjs` file. The default export has one entry
   for each document type, keyed by the type's name in the configuration:

   ```js
   export default {
     adr: {
       validate: (frontmatter) =>
         frontmatter.reviewers?.length
           ? []
           : [
               {
                 severity: "error",
                 message: "An ADR names at least one reviewing team",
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

3. Run the check. A document that breaks the rule appears as an error that starts with
   `hook validate`:

   ```bash
   npx -y @docs-mcp/cli@3 check
   ```

4. Commit the module and the manifest together.

## Rules for a hook module

The engine loads a module only when it meets these rules, and reports a module that doesn't as an
error on the initiative:

- The module is a file inside the initiative's folder.
- Git can commit the file: it isn't ignored or excluded.
- The default export is an object with one entry for each document type. An entry for a type that
  the configuration doesn't have draws a warning.

A `validate` hook is one of two things:

- A function that takes the frontmatter and a context object, and returns a list of issues. Each
  issue has a `severity` of `error` or `warning`, a `message`, and an optional `field`.
- A schema object with a `safeParse` method, such as a Zod schema. Each issue that the schema
  reports becomes an error.

The hooks are synchronous. They receive a frozen copy of the frontmatter, so a hook can't change
what the engine reads. The context object carries the document's `docType`, `id`, `path`, and
`initiative`, the `workspaceRoot`, and the document's `attachments`.

## Where a hook runs

A hook runs on the maintainers' side only: in `docs-mcp check`, in `docs-mcp validate --files`, and
in the internal server's `validate` and `rebuild_graph` tools. An error from a `validate` hook
fails the check and stops the graph build until you fix the document.

The external server never loads a hook, so a consumer's agent doesn't run the module.

The internal server loads an edited module again without a restart. If the module imports helper
files of its own, restart the server after you edit a helper.

## Attach data to a document

A hook often checks data that travels with a document. A document names such files and links in
its `attachments` field, and the hook reads them from the context object:

```yaml
attachments:
  - ../attachments/measurements.json
  - { url: https://example.com/records/442, key: record-442, name: Record 442 }
```

A path is relative to the document, and the file must stay inside the initiative's folder. The
engine parses a local JSON file of up to 1 MB and gives the hook its content. Every other file and
every URL is a link only: the engine never opens a URL.
