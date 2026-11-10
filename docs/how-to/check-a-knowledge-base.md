# Check a knowledge base

The engine checks what code can decide every time: frontmatter, IDs, statuses, tags, required
sections, links between documents, and wiki pages against their sources. This guide shows how to
run the checks, how to make git run them, and how to look at the knowledge base in a browser.

The skills validate the documents that they touch. Run the checks yourself before a commit, and
after you edit a file by hand.

## Run the checks before a commit

In the knowledge base's folder, run the check. The command prints one line for each area and ends
with `PASSED` or `FAILED`:

```bash
npx -y @docs-mcp/cli@3 check
```

Errors fail the check. Warnings are reported and don't fail it. To fail on warnings too, add
`--strict`:

```bash
npx -y @docs-mcp/cli@3 check --strict
```

The check covers the source documents, the references between documents, the wiki, and each
initiative's manifest. If git tracks `graph.json`, the check also fails when that file is out of
date: see [Keep the graph current](#keep-the-graph-current).

## Add a pre-commit hook

A pre-commit hook keeps a failing document out of a commit.

1. Create the `.githooks/pre-commit` file with this content:

   ```sh
   #!/bin/sh
   npx -y @docs-mcp/cli@3 check --strict
   ```

2. Make the file executable:

   ```bash
   chmod +x .githooks/pre-commit
   ```

3. Tell git to use the folder. Each person runs this command one time in their clone:

   ```bash
   git config core.hooksPath .githooks
   ```

4. Commit the `.githooks/pre-commit` file.

If the knowledge base has warnings that you accept for the time being, leave out `--strict` until
the warnings are gone.

## Keep the graph current

`graph.json` at the workspace's root is the graph of documents and links. The engine generates it,
and the skills rebuild it after each change. Choose one of two ways to handle the file:

- Track the file in git. The check then requires it to match the documents. If the check reports
  that the graph is stale, rebuild it and commit the result:

  ```bash
  npx -y @docs-mcp/cli@3 graph build
  ```

- Ignore the file: add `graph.json` to `.gitignore`. The skills rebuild the graph when they need
  it, and the check skips the file.

## Check part of the workspace

To run one area of the checks, use `validate` with a target. The targets are `source`, `wiki`,
`xrefs`, `initiative`, and `all`:

```bash
npx -y @docs-mcp/cli@3 validate --target=wiki
```

To check the frontmatter of the files that you changed and haven't committed, use `--files`. You
can also name the files:

```bash
npx -y @docs-mcp/cli@3 validate --files
```

## See the configuration that the engine reads

To print the configuration as the engine runs on it, use `compile`. Add `--initiative=SLUG` to
include one initiative's manifest:

```bash
npx -y @docs-mcp/cli@3 compile
```

The command also reports a configuration that the engine refuses, with the file and the field.

## View the graph and the status board

To look at the knowledge base in a browser, start the viewer and open the address that it prints:

```bash
npx -y @docs-mcp/cli@3 viz
```

The viewer has two pages: the graph of documents and links, and a board with a tab for each
document type and a column for each status. Keep these limits in mind:

- The viewer listens on `127.0.0.1` only, on port `3000`. To use another port, add `--port=PORT`.
- The viewer reads the knowledge base when it starts. Restart it to see a change.
- The pages load their libraries and fonts from the internet, so the viewer needs a network
  connection.
