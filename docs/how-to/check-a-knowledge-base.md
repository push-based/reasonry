# Check a knowledge base

The `check` command validates the files of a knowledge base. It checks the fields at the top of
each document, such as the ID, the status, and the tags. It also checks the required sections, the
links between documents, and the wiki pages. This guide shows how to run the check, how to make
git run it before each commit, and how to look at the knowledge base in a browser.

The skills validate the knowledge base after each change that they make. Run the check yourself
before a commit, and after you edit a file by hand.

## Run the check before a commit

In the knowledge base's folder, run the check:

```bash
npx -y @push-based/wikiphant@1 check
```

The command prints one line for each area and ends with `PASSED` or `FAILED`. The following output
comes from Wikiphant's test knowledge base:

```text
  [warn] source      0 error(s), 2 warning(s)
  [ ok ] xrefs       0 error(s), 0 warning(s)
  [ ok ] wiki        0 error(s), 0 warning(s)
  [ ok ] initiative  0 error(s), 0 warning(s)

PASSED — 0 error(s), 2 warning(s)
```

The `source` area covers the documents, `xrefs` covers the references between documents, `wiki`
covers the wiki pages, and `initiative` covers each initiative's `initiative.json` file.

An error fails the check. The command lists each error after the lines for the areas, with the ID
of the document. For example, a status that the configuration doesn't define produces this error:

```text
source errors:
  - DEC-VT-0001: Invalid status "approved" (expected: draft, accepted, rejected, superseded)
```

A warning doesn't fail the check, and the output counts the warnings without listing them. To read
the warnings, run `validate`:

```bash
npx -y @push-based/wikiphant@1 validate
```

The report names each file and its warning:

```text
# Validation Report (all)
**Valid:** Yes
**Errors:** 0 | **Warnings:** 2

## Source Issues
- **source/initiatives/test-initiative/decisions/DEC-VT-0009-return-to-service-checks-what-runs-when-and-who-is-answerable.md**: ⚠️ Line 14: states "four checks" but the list below it has 3 items
- **source/initiatives/test-initiative/evidence/EVID-VT-0007-return-to-service-check-coverage-a-census-of-300-network-assets.md**: ⚠️ Table at line 28: column "Assets" totals 300 but its 3 rows sum to 296
```

To make a warning fail the check too, add `--strict`:

```bash
npx -y @push-based/wikiphant@1 check --strict
```

The output for the same knowledge base then ends with
`FAILED — 0 error(s), 2 warning(s) (strict: warnings fail)`.

If git tracks `graph.json`, the check also fails when that file is out of date: see
[Keep the graph current](#keep-the-graph-current).

## Add a pre-commit hook

A pre-commit hook runs the check before each commit. If the check fails, git doesn't create the
commit.

If the knowledge base still has warnings, leave out `--strict` in step 1 until you fix them,
because one warning blocks every commit.

1. Create the `.githooks/pre-commit` file with this content:

   ```sh
   #!/bin/sh
   npx -y @push-based/wikiphant@1 check --strict
   ```

2. Make the file executable:

   ```bash
   chmod +x .githooks/pre-commit
   ```

3. Tell git to use the folder. Each person runs this command once in their own clone, because git
   doesn't share the setting:

   ```bash
   git config core.hooksPath .githooks
   ```

4. Commit the `.githooks/pre-commit` file.

## Keep the graph current

The `graph.json` file in the knowledge base's folder lists the documents and the links between
them. The engine generates the file, and the skills rebuild it after each change. Choose one of two
ways to handle the file:

- **Track the file in git.** The check then fails when the file doesn't match the documents, and
  adds a line such as this one:

  ```text
    [FAIL] graph       tracked, stale: 3 file(s) changed since it was built
  ```

  To fix the failure, rebuild the graph and commit the result:

  ```bash
  npx -y @push-based/wikiphant@1 graph build
  ```

- **Ignore the file.** Add `graph.json` to the `.gitignore` file. The skills rebuild the graph when
  they need it, and the check skips the file. If git already tracks the file, also stop tracking
  it with the following command, which keeps the file on disk:

  ```bash
  git rm --cached graph.json
  ```

If several people change the knowledge base, ignore the file: see
[Keep the graph out of merge conflicts](work-as-a-team.md#keep-the-graph-out-of-merge-conflicts).

## Check part of the knowledge base

To run one area of the check, use `validate` with a target. The targets are `source`, `wiki`,
`xrefs`, `initiative`, and `all`:

```bash
npx -y @push-based/wikiphant@1 validate --target=wiki
```

To check only the files that you changed and haven't committed, use `--files`. This form runs the
`source` and `wiki` areas on those files and skips the references between documents. It prints
nothing when the files pass:

```bash
npx -y @push-based/wikiphant@1 validate --files
```

To check specific files, add their paths after `--files`. The command exits with `0` even when it
reports an error. To get a failing exit status, add `--strict`.

## See the configuration that the engine reads

To print the configuration as the engine reads it, run `compile`:

```bash
npx -y @push-based/wikiphant@1 compile
```

The command prints JSON with two keys: `config`, which holds the content of the
`wikiphant.config.json` file, and `initiatives`, which lists the initiatives. To add the content of
one initiative's `initiative.json` file under a third key, `manifest`, add `--initiative=SLUG`.
Replace `SLUG` with the name of the initiative's folder.

If the engine refuses the configuration, the command names the file and the field instead:

```text
wikiphant: /path/to/team-kb/wikiphant.config.json is invalid:
  types.decision.folder: Invalid input: expected string, received number
```

## View the graph and the status board

To look at the knowledge base in a browser, start the viewer in the knowledge base's folder:

```bash
npx -y @push-based/wikiphant@1 viz
```

The command prints the address of each page, and runs until you press Ctrl+C:

```text
wikiphant viz: http://127.0.0.1:3000/ (graph) · http://127.0.0.1:3000/board.html (board)
wikiphant viz: serving 37 git-visible files under /files/ and the page data; loopback only; Ctrl+C to stop
```

The graph page shows the documents and the links between them. The board has a tab for each
document type and a column for each status.

The viewer has these limits:

- The viewer needs a git repository. In a folder that git doesn't manage, the command ends with an
  error.
- The viewer leaves out the files that git ignores, so a document in a file that `.gitignore`
  excludes doesn't appear.
- The viewer listens on `127.0.0.1` only, so no other machine can open the pages. The port is
  `3000`. To use another port, add `--port=PORT`.
- The viewer reads the knowledge base when it starts. To see a change, restart the viewer.
- The pages load their libraries and fonts from the internet, so the browser needs a network
  connection.
