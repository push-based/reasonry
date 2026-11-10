# Architecture

This repository holds three parts that work together:

- **The docs-mcp engine** (`packages/`) checks and serves a knowledge base: the MCP servers, the
  `docs-mcp` command, the configuration schema, and the migrations between contract versions.
- **The kb-kit plugin** (`plugins/kb-kit/`) holds the procedures that run a knowledge base: 6 skills
  and the briefs they hand to subagents.
- **A workspace** is one knowledge base: its configuration, its documents, and its own rules.
  `evals/workspace/` is the workspace the evals run in.

This document describes how the three parts divide the work and why. It replaces the decision log
of the decoupling refactor that ended on November 4, 2026. The log and the
refactor's state document aren't in this repository's history: a rewrite on November 4, 2026,
removed them with the rest of the repository's Russian text.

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
renames they make, so a migration commit doesn't make every document look new. `list_documents`
filters on both: `date_since` on the `date` field, `changed_since` on the last commit, counting
uncommitted changes too.

An ADR in force that waits on an outside condition, such as a ruling or a purchase, names it in
`waits_on`, so `list_documents` with `waiting: true` lists what a sweep has to check.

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

A deliverable in `output/` can cite any document, a draft ADR, a plan, or a report included. The
preset's rule "Cite what you build on" asks for the source's `(<doc_type>, <status>)` instead of
banning a source, so a reviewer sees the trust level. The removed `author-output-document` skill
banned those sources; the looser rule was kept on November 4, 2026.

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
`generated.at`, and with `wiki_source_drift` when a page cites a source that was superseded or rejected. An export for a consumer is a
selection of the same concepts in `output/okf/`.

## The engine

### Packages and surfaces

The engine has five packages, built with Nx: `core` (the contract, validation, the graph, search,
and migration), `host` (configuration discovery, git, and the file system), `mcp` (the servers and
tools), `cli` (the `docs-mcp` command), and `test-utils`. The packages share one version.

There are two MCP servers. The internal server, `docs-mcp serve`, serves a workspace's maintainers
with 16 tools, including the mutations. The external server, `docs-mcp serve --external`, serves
consumers read-only. Both serve `get_config`. The servers log no calls, and their only MCP resources are the widgets.

`validate` (internal server) and `query_graph` (both servers) link an MCP Apps widget through
`_meta.ui.resourceUri`: a `ui://` resource holding one self-contained HTML page, in
`packages/mcp/src/ui/`. A host without MCP Apps support ignores the link, so the text result stays
complete. A widget reads and selects only: it calls no mutating tool, and a change goes back to
the agent as a message. `query_graph` returns its result in `structuredContent` too, with the
widget's documents and links under `graph_view`; the text stays the same. A result's `_meta` doesn't
reach a widget in Claude Code, so it can't carry the links. `validate` adds no `structuredContent`:
a host can give the model `structuredContent` in place of the text, and its text is a report.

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

The contract is what the engine's own tools take and return, not how the MCP protocol answers
around them. Moving to MCP TypeScript SDK 2, a call to a tool that doesn't exist started failing
with protocol error `-32602` instead of returning a result with `isError: true`. That behavior
belongs to the SDK, no skill depends on it, and it didn't raise the major version.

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
reader also reported 3 real inconsistencies that weren't planted. The key lists them as secondary
findings, which a run gets credit for but doesn't fail on.

After that run, the key moved S5 to the held tensions, because the document labels the second
sense. The drift step and the claim auditor check rules as well as figures, the self-consistency
reader reports a defect when every reading of a term makes the document wrong, and the triager
checks whether a later decision overrode the blocker it holds a document on. A rerun of the drift
case on the same day ($1.61) found SC2 along with SC1, SC3, and SC4.

The full eval on November 9, 2026 ($8.45) found 23 of the key's 25 planted defects and S12 in part,
and called no held tension a defect. It missed T5 until the blocker check became a required step
of the triager's method; a rerun of that case ($1.68) then found T5.

For how to run each, see [Run the evals](CONTRIBUTING.md#run-the-evals).
