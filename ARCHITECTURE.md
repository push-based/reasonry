# Architecture

This repository holds three parts that work together:

- **The docs-mcp engine** (`packages/`) checks and serves a knowledge base: the MCP servers, the
  `docs-mcp` command, the configuration schema, and the migrations between contract versions.
- **The kb-kit plugin** (`plugins/kb-kit/`) holds the procedures that run a knowledge base: 6 skills
  and the briefs they hand to subagents.
- **A workspace** is one knowledge base: its configuration, its documents, and its own rules.
  `evals/workspace/` is the workspace the evals run in.

This document describes how the three parts divide the work and why. It replaces the decision log
of the decoupling refactor that ended on November 4, 2026. The log, its numbered decisions, and the
refactor's state document are in the git history before the commit that added this file.

## Principles

Every rule in this document follows from five principles:

1. The engine doesn't know about the skills: it holds no skill names, brief names, or plugin paths.
2. The skills use only the engine's public contract: the MCP tools, the `docs-mcp` command, the
   configuration and manifest schema, and the workspace layout.
3. Each fact has one owner. The engine owns the machine contract, kb-kit owns procedures and
   editorial policy, and a workspace owns its own values.
4. Keep moving parts and duplicates to a minimum. A file that derives entirely from other sources
   doesn't exist.
5. An engine release doesn't change a workspace's contract silently.

The following table names the owner of each kind of fact:

| Fact | Owner | Where it lives |
| --- | --- | --- |
| Document types, ID forms, statuses and their `live` flag, required sections, wiki page types | The workspace, from the engine's preset | `docs-mcp.config.json` |
| An initiative's prefix, domain, and tag vocabulary | The workspace | `source/initiatives/<slug>/initiative.json` |
| Local rules, writing rules, and rule precedence | The workspace | `AGENTS.md` at the root and in each initiative |
| Rules for reading and changing the corpus | The engine | The built-in skills `corpus-navigation`, `reporting-issues`, and `corpus-maintenance` |
| Procedures: intake, the challenge gate, triage, the regular pass, wiki writing | kb-kit | The skills and their briefs |
| When a document last changed | git | `last_changed` from `read_document` |

## The workspace contract

### Configuration

A workspace starts as a full copy of the engine's preset, `packages/core/examples/default/`, made
by `docs-mcp init`. The preset is the only place default values live: the engine reads the
workspace's configuration and supplies nothing itself, so the schema has no `.default(...)` calls.
A workspace customizes itself by editing its own files, and the engine checks what it reads.

The configuration has two levels. `docs-mcp.config.json` describes the whole workspace.
`initiative.json` holds only what differs between initiatives or moves with an initiative's
folder: `name`, `prefix`, `domain`, `tags`, `recommends`, and optional `hooks`.

Loading is strict:

- The schema is Zod, and the TypeScript type and the JSON Schema
  (`packages/core/schema/docs-mcp.config.schema.json`) derive from it.
- An unknown field and a missing field are errors that name the file and the field path.
- `version` is checked before the schema. An older version tells you to run `docs-mcp migrate`; a
  newer one tells you to upgrade the engine.
- `docs-mcp compile` and the `get_config` tool print the configuration as the engine runs on it,
  with an initiative's manifest when you name the initiative.

### Document types and statuses

A type block names a type's label, ID form (`numbered`, `named`, or `fixed`), folder, statuses,
and section template. Each status carries a `live` flag. The first status is the one a new document
starts in.

The engine knows four roles: `adr` (a decision), `rfc` (an open question), `evidence` (the basis
for a decision), and `report` (a signal about a defect). The role names are fixed and every
workspace has them; a workspace can add types of its own, such as `charter`, `context`, and `plan`
in the preset. Status names are the workspace's, with two exceptions the engine acts on:

- `superseded` is required for `adr` and `evidence`. A superseded document names a successor in
  `succeeded_by`, or carries a banner with the reason when nothing replaces it, and it counts as
  stale in search and in links.
- `resolved` is required for `report`. A resolved report carries a `resolution` block.

The preset's sets follow one rule: the product of the knowledge base is an accepted decision, and
every other document serves one. An ADR is `draft`, `accepted`, `rejected`, or `superseded`; an ADR
that waits on a condition stays `accepted` with the condition in its body. An RFC is `open`,
`resolved`, or `rejected`; a question with a proposed answer is an ADR in `draft`. Evidence,
charters, context, and plans are `active` or `superseded`. A report is `open` or `resolved`, and
declining a report is `resolved` with `action: no-action-needed`.

kb-kit reads statuses from `get_config` and names only the two fixed ones. A document is
*provisional* when it's an ADR or an RFC in its type's first status; any other `live` document
binds.

### Documents

A document is a Markdown file inside a type's folder in an initiative. Type folders are flat: the
status lives only in the frontmatter, `transition_status` never moves a file, and a nested folder
inside a type folder is an error. Files at an initiative's root, raw material in `source/raw/` and
`<initiative>/raw/`, and anything outside type folders aren't documents.

Numbered IDs are global, such as `ADR-VT-0001`. Named and fixed IDs, such as `CHARTER` and
`PLAN-ROADMAP`, are per initiative: the store, the graph, and `validate` namespace them as
`<initiative>/<id>`.

Dates come from two places. The frontmatter `date` records the last status change, an event git
can't tell apart from an edit. `read_document` reports `last_changed` from git. The engine skips
commits listed in `.git-blame-ignore-revs` at the top of the work tree, and still follows the
renames they make, so a migration commit doesn't make every document look new.

Git is the history. There is no changelog per initiative, no call log, and no README per folder:
one README at the workspace root explains the layers, and `get_config` lists the initiatives.

### Initiatives

An initiative is a folder under `source/initiatives/` with an `initiative.json`. A visible folder
without one draws a `validate` warning. `scaffold_initiative` copies the workspace's
`templates/initiative/`, fills `{{name}}`, `{{prefix}}`, `{{slug}}`, `{{domain}}`, and `{{date}}`,
and creates an empty `AGENTS.md`.

`domain` is one phrase about which work needs the knowledge base. `get_activation` on the external
server builds a short stanza from it for a consumer's own `AGENTS.md`: the consumer's agent records
the stanza and calls `get_skill('corpus-navigation')` before it relies on the knowledge base.

Rules have a precedence, written in the preset's `AGENTS.md`: the person's decision on a specific
change, then the initiative's `AGENTS.md`, then the workspace's `AGENTS.md`, then kb-kit's
procedure defaults, then the code and configuration, then examples in the corpus. The closer rule
wins, not the stricter one. The workspace's writing rules are its `AGENTS.md` section "When you
write": the harness reads that file in every session, and a workspace can change the rules. The
cost is that a change to the preset's rules doesn't reach workspaces created earlier.

### The wiki

The wiki is an Open Knowledge Format (OKF) v0.2 bundle. A page is an OKF concept with `type` from
the configuration's `wiki.types`, `title`, `summary`, `initiative`, an optional `intent`,
`sources` as `{ id, resource }` with `resource` the source's path from the wiki root, and
`generated: { at, by }` with a date-time and offset. `wiki/index.md` holds only
`okf_version: "0.2"`; OKF reserves `index.md` and `log.md`, and the wiki has no catalog, log, or
schema file.

The wiki is maintained on request. Changing a source doesn't touch the wiki: `validate` warns with
`wiki_page_stale` when a source's status date or last change in git is newer than the page's
`generated.at`, and with `wiki_source_drift` when a page cites a `superseded` source. An export for a consumer is a
selection of the same concepts in `output/okf/`.

## The engine

### Packages and surfaces

The engine has five packages, built with Nx: `core` (the contract, validation, the graph, search,
and migration), `host` (configuration discovery, git, and the file system), `mcp` (the servers and
tools), `cli` (the `docs-mcp` command), and `test-utils`. The packages share one version.

There are two MCP servers. The internal server, `docs-mcp serve`, serves a workspace's maintainers
with 16 tools, including the mutations. The external server, `docs-mcp serve --external`, serves
consumers read-only. Both serve `get_config`. The servers have no MCP resources and log no calls.

The engine ships three built-in skills through `get_skill`: `corpus-navigation` (how to find and
weigh documents, on both servers), `reporting-issues` (on both servers), and `corpus-maintenance`
(the rules for changing the corpus, internal server only). The skill bodies are rendered from the
configuration, so they never name a status the workspace doesn't have. The internal server's
instructions and the descriptions of the mutation tools point to `corpus-maintenance`, because some
harnesses drop server instructions.

`query_graph` with `command: clusters` and the filters `type`, `without_type`, and
`without_status` finds documents of one type that converge with no governing document of another,
such as evidence with no `live` ADR. `docs-mcp viz` opens the graph and a status board in a
browser.

### Versions and migration

A change to an MCP tool's contract, to the `docs-mcp` command, or to the workspace configuration
needs an engine major version above the last release, raised once per release. A configuration
change also needs a `docs-mcp migrate` step.

`docs-mcp migrate` reads the workspace's files directly, so it works on a workspace the engine
refuses. It's a dry run by default; `--execute` writes. Each step decides whether it applies, and a
second run changes nothing. A step that needs a person asks a question; the answers come from
`--answers <file.json>` shaped `{ "<step>": { "<key>": "<answer>" } }`, and the command exits with
3 while questions remain. An initiative from an older workspace is copied into a current workspace
and migrated from the workspace root: the steps work file by file. Files a workspace never changed
are recognized by sha256, so the migration replaces them without asking.

## The plugin

### Delivery

Claude Code installs kb-kit as a plugin, and the plugin's `.mcp.json` starts the engine with
`npx -y @docs-mcp/cli@3 serve`; npx prefers an engine of that major version the project already
installed. `kb-kit install` writes the same thing for Codex, GitHub Copilot, Cursor, Gemini CLI,
OpenCode, and Kiro: it copies the skills and registers the server in each harness's own file, and
starts a workspace with `docs-mcp init` in an empty folder. `ENGINE_MAJOR` in
`plugins/kb-kit/bin/kb-kit.mjs` is the one place the major version lives; the self-test fails when
`.mcp.json` or a skill names another.

The unit of installation is the whole plugin, so a skill can link to another skill's files. The
plugin has no agents and no hooks: the mutation tools, `validate` at the end of each skill, and
`docs-mcp check` before a commit catch schema errors.

### Skills and briefs

The six skills cover the life of a knowledge base:

| Skill | Work |
| --- | --- |
| `maintain-source` | Intake of raw material, writing ADRs, RFCs, and evidence, status changes through the challenge gate, and removing a mistaken document |
| `research-topic` | Read-only research on a topic, an interview over its open axes, then draft ADRs through `maintain-source` |
| `sweep-corpus` | The regular pass: open decisions, open reports, contradictions and redundancy, gaps in the graph, drift in conclusions, stale wiki pages, and artifact candidates |
| `maintain-knowledge` | Generate, refresh, and remove wiki pages, and export an OKF bundle |
| `bootstrap-initiative` | An interview, one approval, and `scaffold_initiative` |
| `migrate-initiative` | `docs-mcp migrate` with the person answering its questions |

A brief, `references/brief-<name>.md` in the skill that owns it, is the text of a focused
read-only reader. The skill starts a subagent with it, or follows it itself in a harness without
subagents. Read-only behavior rests on the brief's text. `maintain-source` owns
`raw-intake-triager` and `document-self-consistency-reader`; `sweep-corpus` owns
`open-decision-triager`, `group-reader`, `graph-gaps`, `corpus-claim-auditor`, and
`artifact-candidates`.

The skills name tools bare, take types and statuses from `get_config`, start with
`get_skill('corpus-maintenance')` when they write, and point to the workspace's "When you write"
section rather than restating it.

### The main cycle

The cycle produces accepted decisions:

- **An ADR can come from evidence.** When evidence converges on one approach with no binding
  decision, the agent writes an ADR in `draft` that cites it. Intake looks for this in the topics
  of new material; the regular pass looks across the corpus.
- **The challenge gate is an interview.** Before an ADR binds, mechanical lists (reversals,
  evidence currency, open threads) and two readers (contradictions with binding decisions, and the
  ADR's self-consistency) produce findings. The person answers each one, then accepts or rejects
  the ADR, and the outcome goes into the ADR's `## Challenge` section. The self-consistency reader
  runs only here.
- **One conversation order.** `maintain-source/references/conversation.md` is the order for every
  skill: one question at a time for anything that changes a status or makes a document binding,
  and one batch with lines to strike for the rest.
- **Search and apply are separate.** `sweep-corpus` finds and proposes; `maintain-source` and
  `maintain-knowledge` apply what the person approves. Triage has four outcomes per type: `resolve`,
  `record`, `reject`, or `keep` for an RFC, and `accept`, `accept after`, `reject`, or `keep` for an
  ADR.
- **Drift is audited from changed evidence.** The claim auditor checks the key figures of evidence
  that became `superseded`, or was created or changed, since the previous pass; a first pass takes
  all binding evidence.
- **Agent artifacts are the person's.** The regular pass proposes candidates for a rule, skill,
  subagent, or hook with their sources; the person writes the artifact with their own tool.

## The boundary test

`tests/engine-plugin-boundary.test.ts` belongs to neither side. It fails when a file in
`packages/` names `plugins/kb-kit`, a legacy `.claude/skills` or `.claude/agents` path, or a skill
or brief of the plugin; when a file in the plugin names `packages/`, `src/`, `scripts/`, or `tsx`;
and when the plugin names a tool the engine's registry lacks. It allows no exceptions. It
recognizes a tool as `mcp__<server>__<name>` or a backticked `verb_noun` name, so a renamed
one-word tool such as `search` could slip through.

## Evals

The evals run against `evals/workspace/`, which is the preset plus `test-initiative`, a fictional
tram network with planted defects. `tests/eval-workspace.test.ts` keeps it equal to the preset
outside the initiative, and checks that migrating the frozen pre-refactor copy in
`evals/fixtures/legacy-workspace/` reproduces it except for the edits listed in
`evals/fixtures/legacy-workspace.manual-edits.md`.

- `pnpm eval` measures search: recall@10 and MRR over `evals/fixtures/recall-gold-set.json`.
- `pnpm eval:skills` runs the prompts in `evals/cases/` with Claude Code and the working copy of
  kb-kit, in a copy of the workspace outside the repository, and saves the answers. You score them
  by hand against `evals/fixtures/test-initiative-answer-key.md`, which sits outside the workspace
  so that no agent reads it. `tests/answer-key.test.ts` checks that every document and quote the key
  names exists. `claude plugin eval` would score automatically; it was in early access and
  unavailable when the runner was written.

The skill eval on November 4, 2026 (5 cases, $8.49) found 22 of the answer key's 26 planted defects,
2 more in part, and called none of the 9 held tensions a defect. It missed SC2, a plan that still
follows an overtaken fare rule, because the drift step audits evidence figures, not rules, and it
called S5's term drift a held tension. It left S12 unclear and gave T5 without the fare
contradiction behind it. The step 3
reader also reported real inconsistencies the key doesn't list, such as ADR-VT-0005's spare depot
bays.

For how to run each, see [Run the evals](CONTRIBUTING.md#run-the-evals).

## Open items

These items are known and not done:

- **Releases.** The engine and the plugin release through Nx release, the plugin in its own release
  group, with a step that copies the plugin's version into `plugin.json`. Until `@docs-mcp/cli` is
  on npm, the plugin's server starts only where the project installed the engine, and the `$schema`
  URL in the preset doesn't resolve.
- **Two Markdown parsers.** `gray-matter` reads frontmatter and `mdast-util-from-markdown` parses
  bodies; decide whether to keep one, and what `kernel/md/yaml.ts` is for.
- **`docs-mcp viz`** loads d3, marked, DOMPurify, and Google Fonts from a CDN and doesn't work
  offline.
- **The server's name and version** come from the `package.json` in the workspace folder
  (`readPackageInfo` in `packages/host/src/config.ts`), not from the engine.
- **`find_references`** uppercases frontmatter values but compares them with the target ID as
  given, so a namespaced ID such as `test-initiative/CHARTER` never matches (`refs.ts`).
- **`--help` on a command.** Only `docs-mcp --help` and `docs-mcp init --help` print usage.
  `check`, `graph`, `compile`, and `viz` exit with an uncaught `ERR_PARSE_ARGS_UNKNOWN_OPTION`
  stack trace; `validate`, `migrate`, and `upsert` report an unknown option; `serve` ignores the
  flag and starts.
- **MCP TypeScript SDK v2 enhancements.** The engine moved to `@modelcontextprotocol/server` 2.4
  and serves both protocol revisions through `serveStdio`, but adopts none of the optional
  features in the "Enhancements" section of the SDK's upgrade guide.
- **Reading briefs outside the project.** The skills read their briefs from the plugin's folder,
  outside the workspace. A headless `claude -p` run can't read them without `--add-dir`; an
  interactive session asks for permission.
- **Engine checks the skills lean on but the engine lacks:** `validate` checks links to
  `superseded` documents but not to other statuses that aren't `live`; `list_documents` has no date
  filter; `scaffold_document` creates only ADRs, RFCs, and evidence.
- **Low findings of the skill review** (November 4, 2026), left as they were:
  - `maintain-source`: a first intake run has no tracking-file entry to copy; a second gate run
    after a deferral has no recording rule; the stakeholders row asks for a name, not a role;
    stale step numbers in the intake triager brief; the scaffold step doesn't name the values or
    explain `evid` against `evidence`; the ADR guide says `validate` wants a 3-sentence summary;
    the self-consistency brief lost its rule for recovering after context compaction.
  - `maintain-knowledge`: refresh doesn't set `generated.by`; removal goes in a batch though
    `conversation.md` lists removing as one question; guidance on `title` and `summary` was lost;
    export has no rule for a failing check, no spec-version check, and lost three small sourcing
    rules.
  - `sweep-corpus`: report actions don't name the mode that applies them; the old list of rows
    that reverse a recommendation is gone; the triager's `notes` field isn't declared; the
    group-reader method never calls `query_graph status` for `graph_fresh`; two consolidation rules
    and two pairwise drift rows have no home; the claim-auditor hand-off reads as if the caller
    extracts figures; `(<doc_type>, <status>)` citation qualifiers aren't checked; the claim
    auditor names `accepted` and lost "latest by `date`"; two artifact sourcing rules are gone; the
    cross-initiative pair search has no bound.
  - `research-topic`: Phase 7 lists only part of create mode; the brief template's example puts a
    superseded EVID in the inventory; `tension-test.md` still says "the auditor"; a report lookup
    names `open`.
  - `bootstrap-initiative` and `migrate-initiative`: `bootstrap-initiative` doesn't load
    `corpus-maintenance` first, doesn't check that the tag vocabulary has a `topic/*` and a `kind/*`
    value, sets `recommends` to `[]` where the old skill used `["summary"]`, dropped the
    `provenance/*` facet, and doesn't tell the person that `graph.json` changed; a copied
    initiative isn't checked for a taken slug or prefix; nothing tells a maintainer how a consumer
    gets the activation stanza; and with `author-output-document` gone, the preset's `AGENTS.md`
    lets a deliverable cite a draft ADR, a plan, or a report.
