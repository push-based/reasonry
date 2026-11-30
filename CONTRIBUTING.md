# Contributing to Reasonry

Every part of the Reasonry plugin lives under `plugins/reasonry/`. Edit the files there. The plugin
has no build step, and its checks need Node.js 22.18 or later and Claude Code.

The repository also holds the Reasonry engine (`packages/`, `scripts/`, and the pnpm, Nx, and
TypeScript configuration) and a knowledge-base workspace with a fictional eval corpus in
`evals/workspace/`. For the engine, see [Work with the engine](#work-with-the-engine). For the
rules that keep the engine and the plugin apart, see [AGENTS.md](AGENTS.md).

## Try a change

To load your working copy in Claude Code without installing it, start Claude Code in a
knowledge-base workspace with the `--plugin-dir` flag. Replace `REASONRY_DIR` with the path to this
repository:

```bash
claude --plugin-dir REASONRY_DIR/plugins/reasonry
```

To try a change against the eval corpus, start Claude Code in `evals/workspace/`:

```bash
cd evals/workspace && claude --plugin-dir ../../plugins/reasonry
```

To try the installer for another harness without writing files, add `--dry-run`:

```bash
node plugins/reasonry/bin/reasonry-skills.mjs install --target codex --dir PROJECT_DIR --dry-run
```

Replace `PROJECT_DIR` with the knowledge-base workspace.

## Run the checks

Run these checks from the repository root before you commit. The first command validates the
plugin manifest and components:

```bash
claude plugin validate plugins/reasonry
```

The second validates the marketplace file:

```bash
claude plugin validate .
```

The last installs every harness target twice into a temporary workspace and checks the skills and
the server registration:

```bash
node plugins/reasonry/bin/reasonry-skills.mjs --self-test
```

## Check a harness

Claude Code is checked on every change: see [Try a change](#try-a-change). The `reasonry-skills
install` targets for other harnesses need a manual check in the harness itself, after a change to
the installer, to the server registration, or to how skills load. The self-test proves the files are
written; this check proves the harness reads them.

### Prepare a workspace

To prepare a workspace for the check, follow these steps:

1. Create an empty folder outside this repository and initialize git in it.
2. Optional: To check the engine of this repository and not the release on npm, link it into the
   folder: follow
   [Use this repository's engine in another folder](#use-this-repositorys-engine-in-another-folder).
3. Install Reasonry for the harness. Replace `TARGET` with `codex`, `copilot`, `cursor`, `gemini`,
   `opencode`, or `kiro`, and `PROJECT_DIR` with the folder:

   ```bash
   node REASONRY_DIR/plugins/reasonry/bin/reasonry-skills.mjs install --target TARGET --dir PROJECT_DIR
   ```

   The command starts a workspace with `reasonry init`, copies the skills, and registers the
   `reasonry-keeper` server.
4. Create an initiative so the corpus isn't empty: copy
   `REASONRY_DIR/evals/workspace/source/initiatives/test-initiative/` into
   `PROJECT_DIR/source/initiatives/`.

### Run the check

Open the harness in `PROJECT_DIR` and check each item. Ask the agent in the harness for each one
rather than reading files yourself:

| Item | Pass when |
| --- | --- |
| Skills | The agent lists the 6 Reasonry skills: `bootstrap-initiative`, `maintain-source`, `research-topic`, `sweep-corpus`, `maintain-knowledge`, and `migrate-initiative`. |
| Server | The `reasonry-keeper` server is connected and exposes 16 tools, including `get_config`, `get_skill`, and `validate`. |
| Server instructions | Asked what the `reasonry-keeper` server's instructions say, the agent quotes them. If it can't, the harness drops server instructions: record that. |
| Corpus rules | Asked how to change a document, the agent calls `get_skill` with `corpus-maintenance`, prompted by the server instructions or by the descriptions of tools such as `upsert_document`. |
| Workspace rules | Asked for the workspace's writing rules, the agent quotes the "When you write" section of `AGENTS.md`. Gemini CLI reads `AGENTS.md` only when `context.fileName` lists it, and VS Code Copilot only with `chat.useAgentsMdFile` turned on. |
| A skill run | `sweep-corpus` with only step 1, open decisions, reports the open questions of `test-initiative`. |

Record the result with the harness version and the date in the pull request that changed the
installer. A failed item is a bug in the installer or a gap in the harness: name which.

## Work with the engine

This repository is the source of the Reasonry engine. The engine validates the eval corpus and
runs the MCP server that the skills call. It needs Node.js 22.18 or later
and pnpm 11.

To install the dependencies and build the packages, run this command from the repository root:

```bash
pnpm install
```

The following commands cover the engine's own tests, the linter, the formatter check, the corpus checks, and the MCP server:

```bash
pnpm test
```

```bash
pnpm lint
```

```bash
pnpm format:check
```

```bash
pnpm check
```

```bash
pnpm mcp:keeper
```

`pnpm check` and the `pnpm mcp` scripts run in `evals/workspace/`. `pnpm check` validates the
workspace's `source/` and `wiki/`. `graph.json` is generated
and git ignores it. To build it, run this command in `evals/workspace/`:

```bash
node ../../packages/cli/bin/reasonry.js graph build
```

### Use this repository's engine in another folder

`npx -y @push-based/reasonry@2` runs the engine that a folder has in `node_modules`, and fetches
the release from npm only when the folder has none. To run your working copy of the engine in a
workspace outside this repository, link it into that workspace. Replace `REASONRY_DIR` with the
absolute path of this repository:

1. In this repository, build the engine:

   ```bash
   pnpm install
   ```

2. In the workspace's folder, create the folders that npx reads:

   ```bash
   mkdir -p node_modules/@push-based node_modules/.bin
   ```

3. Link the engine package:

   ```bash
   ln -s REASONRY_DIR/packages/cli node_modules/@push-based/reasonry
   ```

4. Link the `reasonry` command:

   ```bash
   ln -s ../@push-based/reasonry/bin/reasonry.js node_modules/.bin/reasonry
   ```

5. Add `node_modules/` to the workspace's `.gitignore` file, so that git doesn't track the links.

The link works while the version in `packages/cli/package.json` has the major version that the
command names. After a change to the engine, run `pnpm install` again, and restart the
`reasonry-keeper` server, because a running server keeps the earlier build.

### Use the eval workspace

`evals/workspace/` is a Reasonry workspace, so you can run the skills against the eval corpus
there. These files in `evals/workspace/` wire it together:

| File | Role | First-use step |
| --- | --- | --- |
| `AGENTS.md` | The workspace's own rules: precedence, writing, and local rules. The skills read it. | None. Codex, Copilot, Cursor, and other harnesses read it directly. |
| `CLAUDE.md` | Imports `AGENTS.md`, because Claude Code reads `CLAUDE.md`, not `AGENTS.md`. | None |
| `.claude/settings.json` | Declares the repository root as the `reasonry` marketplace and enables `reasonry@reasonry`. The plugin starts its `reasonry-keeper` server with `npx -y @push-based/reasonry@2 serve`, and npx finds the engine the repository root depends on, so the server runs without npm. | Run `pnpm install` in the repository root to build `dist/`. Accept the plugin install prompt when you trust the folder. Headless `claude -p` runs don't prompt, so for those pass `--plugin-dir ../../plugins/reasonry`. |
| `wiki/` | The wiki layer: `index.md` with the OKF version and no pages. `maintain-knowledge` writes pages. | None |
| `output/` | Where people keep deliverables, and where `maintain-knowledge` export writes bundles. | None |

An installed plugin is a cached copy. While you edit `plugins/reasonry/`, start Claude Code with
`--plugin-dir ../../plugins/reasonry` to load the working copy instead.

## Run the evals

The evals measure the engine's search and the plugin's skills against `evals/workspace/`. Both
need the engine built: run `pnpm install` first.

The search eval runs the queries in `evals/fixtures/recall-gold-set.json` and prints recall@10 and
MRR. It costs nothing to run:

```bash
pnpm eval
```

The skill eval runs each prompt in `evals/cases/` with Claude Code and your working copy of
Reasonry, in a fresh copy of `evals/workspace/` outside the repository. It calls a model, and
`EVAL_BUDGET_USD` caps the spend per case (default 5). To run every case, or name the cases to
run:

```bash
pnpm eval:skills
```

```bash
pnpm eval:skills drift self-consistency
```

The runner writes each answer to `evals/results/TIMESTAMP/CASE.json`, and the files a case changed
to `CASE.changes`, which stays empty for a correct run. Score the answers by hand against
`evals/fixtures/test-initiative-answer-key.md`: each case covers the answer-key rows of the skill
step or brief its prompt names. The answer key sits outside the workspace so that no agent reads
it during a run.

## Preview the documentation site

The `website/` folder holds a [Docusaurus](https://docusaurus.io/) site that renders the Markdown
files in `docs/` in place. The site has no content of its own:

- The sidebar follows the order of the pages in `docs/README.md`.
- A link from a page to a file outside `docs/`, such as a skill, points to that file on GitHub.
- The look follows the PushBased design system. `website/src/css/custom.css` holds its colors,
  type, and radius, and maps them to the theme's variables.

The site installs apart from the engine's workspace, with its own lockfile. To preview the site
while you edit a page, run these commands:

```bash
cd website && pnpm install
```

```bash
pnpm start
```

To check the pages, build the site. The build fails on a broken link or a broken heading anchor:

```bash
pnpm build
```

The `.github/workflows/docs.yml` workflow builds the site and publishes it to GitHub Pages on
every push to `main` that changes `docs/` or `website/`. You can also start the workflow by hand
from the **Actions** tab. The repository's Pages source must be **GitHub Actions**. The `url` and
`baseUrl` values in `website/docusaurus.config.js` name the address on GitHub Pages: change them
if the site is published elsewhere.

## Release the engine and the plugin

Two GitHub Actions workflows release the engine and the plugin with `nx release`. Nx derives each
version from the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) since the
last release tag, so don't edit a `version` field by hand. The following table lists the two
release groups in `nx.json`:

| Group | Packages | Version | Tag |
| --- | --- | --- | --- |
| `engine` | `@push-based/reasonry-core`, `@push-based/reasonry-host`, `@push-based/reasonry-mcp`, and `@push-based/reasonry` | One version that the 4 packages share | `PACKAGE_NAME@X.Y.Z` for each package |
| `plugin` | `@push-based/reasonry-skills` | Its own version, in `plugins/reasonry/package.json` and in `plugins/reasonry/.claude-plugin/plugin.json` | `reasonry--vX.Y.Z`, the tag that `claude plugin tag` creates |

A commit counts toward a group when the commit changes a file in one of the group's packages. A
`feat` commit raises the minor version, a `fix` commit raises the patch version, and a breaking
change raises the major version. `docs` and `chore` commits don't release anything: if consumers
need a change to a skill, give the commit the type `fix` or `feat`.

To release, follow these steps:

1. Merge the changes to `main`.
2. On the repository's **Actions** tab, run the **Release** workflow on `main`. The workflow
   raises the versions, commits them as `chore(release): publish`, pushes the tags, and creates a
   GitHub release with the changelog of each released package. A group without a `feat`, `fix`, or
   breaking commit keeps its version.
3. Run the **Publish** workflow on `main`. The workflow publishes each package whose version isn't
   on npm.

To preview a release without changing anything, run this command from the repository root:

```bash
pnpm nx release --skip-publish --dry-run
```

Both workflows run in the `release` environment of the repository. The **Release** workflow
pushes as the PushBased Bot GitHub App and reads `GH_APP_ID` and `GH_APP_PRIVATE_KEY` from that
environment. The **Publish** workflow needs no npm token: each package on npm names
`publish.yml` and the `release` environment as its
[trusted publisher](https://docs.npmjs.com/trusted-publishers).

Consumers pick up a release with their own tools. The plugin starts the engine as
`@push-based/reasonry@2`, so an engine release within that major version needs no plugin release.
Claude Code keeps a cached copy of each installed plugin version and replaces the copy only when the
version changes. To pick up a plugin release in Claude Code, run `claude plugin marketplace update
reasonry`, and then run `claude plugin update reasonry@reasonry`. In other harnesses, run
`reasonry-skills install` again.
