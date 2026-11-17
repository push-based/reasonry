# Commands and tools

This page lists the `wikiphant` command of the engine, the `wikiphant-skills` installer of the
plugin, and the tools of the two MCP servers. The engine's own help is the authority for the
commands: `npx -y @wikiphant/cli@4 --help` prints every command with its options, and `COMMAND
--help` prints one command.

## The Wikiphant command

Run the command in the workspace's root as `npx -y @wikiphant/cli@4 COMMAND`. The command needs
Node.js 22.18 or later. The following output is the help of version 4.0.0:

```text
usage: wikiphant <command> [options]

  init [PATH]                               start a workspace as a copy of the engine's preset
  serve [--reader] [--config=<path>]     start the MCP server over stdio (the Keeper server, or the Reader server for consumers)
  check [--strict]                          the one command to run before committing; --strict fails on warnings too
  validate [--target=<t>] [--strict] [--dirs=<d>]...
                                            run the validation cores (target: source | wiki | xrefs | initiative | all)
  validate --files [paths...]               the write-time guard: frontmatter and hooks for the given files, or every uncommitted corpus file
  graph build                               rebuild graph.json
  upsert --spec=<file> [--execute]          create or update one document from a JSON request, validated before the write
  viz [--port=<n>]                          serve the graph view and status board on 127.0.0.1 (default port 3000)
  migrate [PATH] [--execute] [--answers=<file>]
                                            bring a workspace up to this engine's contract; dry run unless --execute
  compile [--initiative=<slug>] [--config=<path>]
                                            print the workspace configuration as JSON, with one initiative's manifest
  --version                                 print the engine's version
```

The following table lists the commands:

| Command | What it does | Changes files |
| --- | --- | --- |
| `init [PATH]` | Starts a workspace as a copy of the engine's preset. Keeps a file that the folder already has, and refuses a folder that has a `wikiphant.config.json` file | Yes |
| `serve [--reader] [--config=PATH]` | Starts an MCP server over stdio: the Keeper server for maintainers, or the Reader server for consumers with `--reader` | No. The server's tools do |
| `check [--strict]` | Runs every validation, and the freshness check for a `graph.json` file that is in git. Lists the errors and counts the warnings. `--strict` fails on warnings too | No |
| `validate [--target=TARGET] [--strict] [--dirs=DIR]` | Runs one area of the validation, and lists each error and warning: `source`, `wiki`, `xrefs`, `initiative`, or `all`. `--dirs` narrows the `source`, `wiki`, or `xrefs` target to one folder, and can repeat | No |
| `validate --files [PATHS]` | Checks the frontmatter and the hooks of the named files, or of every uncommitted document. Exits with `0` unless `--strict` is set | No |
| `graph build` | Rebuilds `graph.json` | Yes |
| `upsert --spec=FILE [--execute]` | Creates or updates one document from a JSON request, and validates it before the write | Only with `--execute` |
| `viz [--port=PORT]` | Serves the graph view and the status board on `127.0.0.1`, port `3000` by default. Needs a git work tree | No |
| `migrate [PATH] [--execute] [--answers=FILE]` | Brings a workspace up to the engine's contract | Only with `--execute` |
| `compile [--initiative=SLUG] [--config=PATH]` | Prints the workspace's configuration as JSON, with one initiative's manifest when you name it | No |
| `--version` | Prints the engine's version | No |

The command reads the workspace in the current folder: the folder with the
`wikiphant.config.json` file. The `--config` option names another configuration file. It doesn't
change the folder that the command reads.

The command exits with one of these codes:

- `0`: the command succeeded.
- `1`: the command found errors or failed. For example, the check failed, `upsert` refused a
  document, or the engine refused the workspace's configuration.
- `2`: the command line has a usage error.
- `3`: `migrate` has questions that need your answers.

## The wikiphant-skills command

The `wikiphant-skills` command installs the skills and registers the server for a harness other than
Claude Code. Before the first release of `@push-based/wikiphant` on npm, run it from a clone of the
Wikiphant repository as `node WIKIPHANT_DIR/plugins/wikiphant/bin/wikiphant-skills.mjs`. It has
these forms:

- `wikiphant-skills install --target HARNESS[,HARNESS] [--dir PROJECT] [--dry-run]`: Copies the
  skills into the project, registers the `wikiphant-keeper` server in the harness's own file, and
  starts a workspace if the project has none. `--dry-run` shows the files without writing them.
- `wikiphant-skills targets`: Lists the harnesses that the command supports.
- `wikiphant --self-test`: Installs every target two times into a temporary folder and checks the
  result.

For the files that each harness gets, see
[Install for other harnesses](../../plugins/wikiphant/README.md#install-for-other-harnesses) in the
plugin README.

## MCP servers and tools

The engine has two MCP servers, so that a consumer can't reach a tool that changes documents:

- The Keeper server, `wikiphant serve`, is for the people and agents that maintain the knowledge
  base. The Wikiphant plugin starts it. It has 16 tools.
- The Reader server, `wikiphant serve --reader`, is for agents in other repositories. It has 9
  tools, and the only change that it can make is to file a report.

The following table lists the tools:

| Tool | What it does | Server | Changes files |
| --- | --- | --- | --- |
| `get_config` | Returns the configuration: the document types with their statuses and ID rules, the wiki page types, and the initiatives. With `initiative`, also that initiative's manifest | Both | No |
| `get_skill` | Returns one of the engine's built-in guides | Both | No |
| `search` | Searches all documents by keyword, with filters for initiative, type, status, and tags | Both | No |
| `read_document` | Reads one document by its ID: the frontmatter, the date of the last change in git, and the body | Both | No |
| `list_documents` | Lists documents by type, status, tags, initiative, and date | Both | No |
| `find_references` | Finds every reference to a document ID, or lists documents that nothing references | Both | No |
| `query_graph` | Queries the graph: what a document builds on, what builds on it, clusters, orphans, contradictions between linked documents, and whether the graph is current | Both | No |
| `report_issue` | Files a report in `source/reports/` about drift, a contradiction, or missing evidence | Both | Yes |
| `get_activation` | Returns the stanza that tells a consumer's agent when to consult the knowledge base | Reader | No |
| `validate` | Runs the validation and returns the errors and warnings | Keeper | No |
| `audit_values` | Lists the values that a frontmatter field takes across all documents | Keeper | No |
| `scaffold_document` | Creates a document of any type except `report`, with its ID and the required headings of the type's template. A numbered type gets the next free number | Keeper | Yes |
| `upsert_document` | Creates or updates a document from structured input, and validates it before the write | Keeper | Yes |
| `transition_status` | Changes a document's status, and writes the successor or the reason for a superseded document | Keeper | Yes |
| `rebuild_graph` | Rebuilds `graph.json` | Keeper | Yes |
| `scaffold_initiative` | Creates an initiative from the workspace's template | Keeper | Yes |
| `recover_initiative` | Builds an `initiative.json` manifest again when it is missing or corrupt | Keeper | Yes |

Every tool that changes files, except `rebuild_graph`, is a dry run by default: it returns a
preview and writes only when the call sets `execute` to `true`. The engine has no tool that
deletes a document.

## Filters of search and list_documents

The `search` and `list_documents` tools take the following parameters. All filters combine, and a
document must pass every one:

| Parameter | Tool | What it does |
| --- | --- | --- |
| `query` | `search` | The text to search for. Required |
| `initiative` | Both | Keeps the documents of one initiative |
| `doc_type` | Both | Keeps the documents of one type. In `search`, `wiki` keeps the wiki pages |
| `status` | Both | Keeps the documents in one status, or in any status of a list |
| `exclude_status` | Both | Drops the documents in the listed statuses, such as the statuses that aren't live |
| `tags` | Both | Keeps the documents that have at least one of the listed tags |
| `provenance` | `search` | Keeps the documents that have one `provenance/` tag |
| `limit` | `search` | The largest number of results. The default is 20 |
| `suggest` | `search` | Returns suggestions when nothing matches. On by default |
| `date_since` | `list_documents` | Keeps the documents whose `date` field is on or after a day. The field records the last status change |
| `changed_since` | `list_documents` | Keeps the documents whose last commit is on or after a day, and the documents with uncommitted changes. The commits in `.git-blame-ignore-revs` don't count |
| `waiting` | `list_documents` | With `true`, keeps the documents that have a `waits_on` condition. With `false`, keeps the documents without one |
| `group_by` | `list_documents` | Groups the result by `doc_type`, `status`, or `initiative` |

To read one document whose ID you have, use `read_document`: `search` matches text and doesn't
resolve IDs.

## Commands of query_graph

The `query_graph` tool takes a `command`, and for some commands the `id` of a document. The
`initiative` parameter narrows every command to one initiative:

- `ancestors`: The documents that the document builds on. Needs `id`.
- `descendants`: Every document that builds on the document, directly or through others. Needs
  `id`.
- `impact`: The documents that build on the document, down to a `depth`. Needs `id`.
- `path`: The shortest path from `id` to `target`.
- `blocked`: The documents in their first status that depend on a decision still in its first
  status.
- `gating`: The undecided decisions that the most documents depend on.
- `orphans`: The source documents that nothing links to.
- `coverage`: The documents in a settled status, such as accepted decisions, that no wiki page
  cites.
- `clusters`: Groups of 3 or more related source documents. With `type` and `without_type`, only
  the groups that hold at least 2 live documents of one type and no live document of another,
  such as evidence that agrees with no decision. `without_status` names other statuses to exclude.
- `components`: The connected groups of 3 or more documents.
- `centrality`: The source documents ranked by PageRank, which shows the decisions and evidence
  that the most other documents depend on.
- `contradictions`: Pairs of linked documents whose statuses conflict.
- `status`: Whether `graph.json` matches the documents.

The `edgeType` parameter limits `ancestors`, `descendants`, `impact`, and `orphans` to one kind of
link: `related` for the `links` field, `supersedes` for the `succeeded_by` field, `resolves`,
`refined_by`, `sources` for the sources of a wiki page, or `blocked_by` for the dependencies that
the engine derives.

## The upsert request

The `upsert` command and the `upsert_document` tool create or update one document from a JSON
request. The request has these fields:

- `id`: The document to update. Leave it out to create a document.
- `type`, `initiative`, and `title`: Required to create a document. `type` is any type in the
  configuration except `report`. In an update, `title` replaces the title.
- `name`: To create a document of a type with named IDs, the name part of the ID.
- `frontmatter`: Fields to set. A value of `null` removes a field. The request can't set `id`,
  `doc_type`, `initiative`, or `status`: a status changes through `transition_status`.
- `sections`: The body's sections by their second-level heading. A value of `null` removes a
  section, and the sections that the request doesn't name stay as they are.
- `data`: Structured content for the `format` hook of the initiative, in place of `sections`.

This request creates a draft decision with the next free ID in the workspace of the
[tutorial](../tutorials/first-knowledge-base.md). The tags come from that initiative's tag list:

```json
{
  "type": "decision",
  "initiative": "team-tooling",
  "title": "A reviewer on duty rotates each week",
  "frontmatter": {
    "summary": "One reviewer on duty takes the first review of every pull request. The duty rotates each week.",
    "tags": ["topic/code-review", "kind/decision"],
    "owners": ["Platform team"],
    "links": ["EVID-TT-0001"]
  },
  "sections": {
    "Context": "In December 2025, the median wait for a first review was 26 hours (EVID-TT-0001).",
    "Decision": "One reviewer on duty takes the first review of every pull request. The duty rotates each Monday.",
    "Consequences": "The reviewer on duty has less time for their own work during that week.",
    "Alternatives Considered": "Each team checks its open pull requests each morning, with no reviewer on duty."
  }
}
```

To preview the document, pass the request's file to the command. To write the document, add
`--execute`. Replace `REQUEST_FILE` with the path of the file:

```bash
npx -y @wikiphant/cli@4 upsert --spec=REQUEST_FILE
```

For the preceding request, the preview starts with these lines, and the text of the document
follows them:

```text
🔍 Preview (dry run)

**ID:** DEC-TT-0002 _(provisional — not reserved; re-run with execute:true one document at a time)_
**File:** /path/to/team-kb/source/initiatives/team-tooling/decisions/DEC-TT-0002-a-reviewer-on-duty-rotates-each-week.md

**Changes:**
- create DEC-TT-0002
- set frontmatter.summary
- add frontmatter.tags
- set frontmatter.owners
- set frontmatter.links
- replace section "Context"
- replace section "Decision"
- replace section "Consequences"
- replace section "Alternatives Considered"
```

The engine validates the result before the write. If the document has errors, the engine lists
them and writes nothing, and the command exits with `1`. The command doesn't rebuild the graph:
after a write, run `graph build`.

The command suits scripts that create documents from structured data. For documents that need
judgment, use the `maintain-source` skill, which also checks for duplicates and applies the writing
rules.

## Built-in guides

The engine has 3 guides, which an agent loads with the `get_skill` tool. The engine renders
them from the workspace's configuration, so a guide names only the statuses that the workspace
has:

- `corpus-navigation`: How to find documents and how far to trust each kind. Both servers.
- `reporting-issues`: When and how to file a report. Both servers.
- `corpus-maintenance`: The rules for every change to the documents. Keeper server only.

The Wikiphant skills build on these guides. A consumer's agent needs only the first two.
