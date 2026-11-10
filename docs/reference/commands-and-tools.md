# Commands and tools

This page lists the `docs-mcp` command of the engine, the `kb-kit` installer of the plugin, and the
tools of the two MCP servers. The engine's own help is the authority for the commands:
`npx -y @docs-mcp/cli@3 --help` prints every command with its options.

## The docs-mcp command

Run the command in the workspace's root as `npx -y @docs-mcp/cli@3 COMMAND`. The command needs
Node.js 22.18 or later. The following table lists the commands:

| Command | What it does | Changes files |
| --- | --- | --- |
| `init [PATH]` | Starts a workspace as a copy of the engine's preset. Keeps a file that the folder already has, and refuses a folder that has a `docs-mcp.config.json` file | Yes |
| `serve [--external] [--config=PATH]` | Starts an MCP server over stdio: the internal server for maintainers, or the external server for consumers with `--external` | No. The server's tools do |
| `check [--strict]` | Runs every validation, and the freshness check for a tracked `graph.json` file. `--strict` fails on warnings too | No |
| `validate [--target=TARGET] [--strict]` | Runs one area of the validation: `source`, `wiki`, `xrefs`, `initiative`, or `all` | No |
| `validate --files [PATHS]` | Checks the frontmatter and the hooks of the named files, or of every uncommitted document | No |
| `graph build` | Rebuilds `graph.json` | Yes |
| `upsert --spec=FILE [--execute]` | Creates or updates one document from a JSON request, and validates it before the write | Only with `--execute` |
| `viz [--port=PORT]` | Serves the graph view and the status board on `127.0.0.1`, port `3000` by default | No |
| `migrate [PATH] [--execute] [--answers=FILE]` | Brings a workspace up to the engine's contract | Only with `--execute` |
| `compile [--initiative=SLUG] [--config=PATH]` | Prints the workspace's configuration as JSON, with one initiative's manifest when you name it | No |
| `--version` | Prints the engine's version | No |

The command reads the workspace in the current folder: the folder with the
`docs-mcp.config.json` file. The `--config` option names another configuration file. It doesn't
change the folder that the command reads.

The command exits with one of these codes:

- `0`: the command succeeded.
- `1`: the check failed, or the engine refused the workspace's configuration.
- `2`: the command line has a usage error.
- `3`: `migrate` has questions that need your answers.

## The kb-kit command

The `kb-kit` command installs the skills and registers the server for a harness other than Claude
Code. Before the first release of `@push-based/kb-kit` on npm, run it from a clone of the kb-kit
repository as `node KB_KIT_DIR/plugins/kb-kit/bin/kb-kit.mjs`. It has these forms:

- `kb-kit install --target HARNESS[,HARNESS] [--dir PROJECT] [--dry-run]`: Copies the skills into
  the project, registers the `docs-mcp` server in the harness's own file, and starts a workspace
  if the project has none. `--dry-run` shows the files without writing them.
- `kb-kit targets`: Lists the harnesses that the command supports.
- `kb-kit --self-test`: Installs every target two times into a temporary folder and checks the
  result.

For the files that each harness gets, see
[Install for other harnesses](../../plugins/kb-kit/README.md#install-for-other-harnesses) in the
plugin README.

## MCP servers and tools

The engine has two MCP servers, so that a consumer can't reach a tool that changes documents:

- The internal server, `docs-mcp serve`, is for the people and agents that maintain the knowledge
  base. The kb-kit plugin starts it. It has 16 tools.
- The external server, `docs-mcp serve --external`, is for agents in other repositories. It has 9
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
| `get_activation` | Returns the stanza that tells a consumer's agent when to consult the knowledge base | External | No |
| `validate` | Runs the validation and returns the errors and warnings | Internal | No |
| `audit_values` | Lists the values that a frontmatter field takes across all documents | Internal | No |
| `scaffold_document` | Creates an ADR, an RFC, or evidence with the next free ID and the type's template | Internal | Yes |
| `upsert_document` | Creates or updates a document from structured input, and validates it before the write | Internal | Yes |
| `transition_status` | Changes a document's status, and writes the successor or the reason for a superseded document | Internal | Yes |
| `rebuild_graph` | Rebuilds `graph.json` | Internal | Yes |
| `scaffold_initiative` | Creates an initiative from the workspace's template | Internal | Yes |
| `recover_initiative` | Builds an `initiative.json` manifest again when it is missing or corrupt | Internal | Yes |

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
| `tags` | Both | Keeps the documents that carry at least one of the listed tags |
| `provenance` | `search` | Keeps the documents that carry one `provenance/` tag |
| `limit` | `search` | The largest number of results. The default is 20 |
| `suggest` | `search` | Returns suggestions when nothing matches. On by default |
| `date_since` | `list_documents` | Keeps the documents whose `date` field is on or after a day. The field records the last status change |
| `changed_since` | `list_documents` | Keeps the documents whose last commit is on or after a day, and the documents with uncommitted changes |
| `waiting` | `list_documents` | With `true`, keeps the documents that have a `waits_on` condition |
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
  the groups that hold live documents of one type and none of another, such as evidence that
  agrees with no decision.
- `components`: The connected groups of 3 or more documents.
- `centrality`: The source documents ranked by PageRank, which shows the decisions and evidence
  that the most other documents rest on.
- `contradictions`: Pairs of linked documents whose statuses conflict.
- `status`: Whether `graph.json` matches the documents.

## The upsert request

The `upsert` command and the `upsert_document` tool create or update one document from a JSON
request. The request has these fields:

- `id`: The document to update. Leave it out to create a document.
- `type`, `initiative`, and `title`: Required to create a document. `type` is any type in the
  configuration except `report`.
- `name`: To create a document of a type with named IDs, the name part of the ID.
- `frontmatter`: Fields to set. A value of `null` removes a field. The request can't set `id`,
  `doc_type`, `initiative`, or `status`: a status changes through `transition_status`.
- `sections`: The body's sections by their second-level heading. A value of `null` removes a
  section, and the sections that the request doesn't name stay as they are.
- `data`: Structured content for the `format` hook of the initiative, in place of `sections`.

This request creates a draft decision with the next free ID:

```json
{
  "type": "adr",
  "initiative": "team-tooling",
  "title": "Review every pull request within 1 working day",
  "frontmatter": {
    "tags": ["topic/review", "kind/decision"],
    "owners": ["platform-team"],
    "summary": "Every pull request gets a first review within 1 working day."
  },
  "sections": {
    "Context": "The median wait for a first review was 26 hours.",
    "Decision": "Every pull request gets a first review within 1 working day.",
    "Consequences": "The owning team checks its open pull requests each morning.",
    "Alternatives Considered": "A reviewer on duty who rotates each week."
  }
}
```

To preview the document, pass the request's file to the command. To write the document, add
`--execute`. Replace `REQUEST_FILE` with the path of the file:

```bash
npx -y @docs-mcp/cli@3 upsert --spec=REQUEST_FILE
```

The engine validates the result before the write, and refuses a document with errors. The command
suits scripts that create documents from structured data. For documents that need judgment, use
the `maintain-source` skill, which also checks for duplicates and applies the writing rules.

## Built-in guides

The engine ships three guides, which an agent loads with the `get_skill` tool. The engine renders
them from the workspace's configuration, so a guide names only the statuses that the workspace
has:

- `corpus-navigation`: How to find documents and how far to trust each kind. Both servers.
- `reporting-issues`: When and how to file a report. Both servers.
- `corpus-maintenance`: The rules for every change to the documents. Internal server only.

The kb-kit skills build on these guides. A consumer's agent needs only the first two.
