import type { Skill } from "./types.js";
import { SOURCING_RULES } from "./shared.js";

export const corpusNavigation: Skill = {
  name: "corpus-navigation",
  description:
    "Map of the documentation corpus: source-vs-wiki, document types, and how to route a question to the right tool and document.",
  keywords: ["navigation", "overview", "getting started", "where to look", "doc types", "wiki", "initiatives"],
  body: `# Skill: Navigating the documentation corpus

Read this first when you start working against this knowledge base. It tells you
what exists, how it is organized, and which tool answers which kind of question.

## Two kinds of content

- **Source documents — the governed record.** Decisions (ADRs), proposals
  (RFCs), evidence (EVIDs), plus living reference docs (charter, context, plan)
  and agent-filed reports. These are authoritative and human-reviewed. Treat
  them as the source of truth.
- **Wiki pages — synthesized summaries.** IDs start with \`wiki/\`. These are
  generated syntheses across many source docs: a fast on-ramp, but **lossy**.
  Never rely on a wiki page alone for a governed fact — confirm against the
  source document it cites.

## How a workspace is organized

Documents are grouped into one or more **initiatives** (top-level themes or
programs). The actual initiatives, document types, statuses, tags, and link
types are **configured per workspace** — do not assume a fixed taxonomy.
Discover the real values at runtime instead of guessing:

- \`list_documents\` — browse and group by type, status, or tags to see what the
  workspace actually defines.
- The server's own configuration and startup instructions describe the
  document types, tags, and link types in effect.

The patterns below describe the common model this server implements.

## Document types and IDs

| Type | Meaning |
| --- | --- |
| \`adr\` | A decision that was made |
| \`rfc\` | A proposal under discussion |
| \`evidence\` | Proof — benchmark, PoC, analysis |
| \`report\` | Agent-filed issue about source docs |
| \`charter\` / \`context\` / \`plan\` | Living reference (goals, glossary, roadmap) |

IDs follow a \`TYPE-NNNN\` pattern, optionally with an initiative infix — e.g.
\`ADR-0001\` or \`ADR-PROJ-0001\`, \`RFC-0002\` or \`RFC-PROJ-0002\`. Wiki IDs look like
\`wiki/<area>/<page>\`. Do not invent IDs — obtain them from \`search\` or
\`list_documents\`.

Tags carry a workspace-defined taxonomy (for filtering and grouping). Read the
configured tag values rather than assuming any particular scheme.

## Routing: question → tool → document

| You want to know… | Start with | Then |
| --- | --- | --- |
| "Is there a decision about X?" | \`search("X")\` | \`read_document\` on the top hit |
| "Everything accepted of a given type" | \`list_documents(doc_type=..., status=accepted)\` | \`read_document\` |
| "The full text of a known ID" | \`read_document(id)\` | — |
| "What depends on this decision (full blast radius, transitive)?" | \`query_graph(descendants, id=...)\` | \`read_document\` on each |
| "What directly builds on this (immediate dependents)?" | \`query_graph(impact, id=...)\` | — |
| "What does this decision rest on?" | \`query_graph(ancestors, id=...)\` | \`read_document\` on each |
| "Which decisions are load-bearing (keystones)?" | \`query_graph(centrality)\` | \`read_document\` on the top-ranked |
| "How are two documents connected?" | \`query_graph(path, id=A, target=B)\` | read the chain of links |
| "What links to a given ID?" | \`find_references(id)\` | \`read_document\` on each citer |
| "Accepted docs with no wiki coverage / orphans" | \`query_graph(coverage)\` / \`query_graph(orphans)\` | triage the gaps |
| "Where governed docs conflict or cite stale ones" | \`query_graph(contradictions)\` | read **both** before concluding |
| "What in-progress docs are blocked on an unfinished decision" | \`query_graph(blocked)\` | accept the gating ADR(s) to unblock |
| "Which unfinished decision unblocks the most if accepted" | \`query_graph(gating)\` | ranked by fan-out — ratify top-of-list first |
| "Is the materialized graph current?" | \`query_graph(status)\` | rebuild if stale (see Graph freshness) |
| "A quick orientation on a topic" | \`search\` for a \`wiki/\` page | confirm against cited source |

## Edge types (how documents link)

Links are **untyped** — one flat list plus three structural fields:

| Field | Meaning |
| --- | --- |
| \`links\` | flat list of documents this one relates to — the only general edge you author |
| \`succeeded_by\` | this document was replaced, absorbed, or partly overtaken by those listed |
| \`resolves\` | this ADR settled the listed RFC(s) |
| \`refined_by\` | the listed newer documents add detail; this one still holds |

An edge no longer says what kind of document sits on the other end — read the
target's own \`doc_type\` for that. Pair \`succeeded_by\` with \`status\`: retired
carries both, while an \`accepted\` document with a non-empty \`succeeded_by\` is
still authoritative for whatever its successors did not take over.

Consequences:

- **\`descendants\` merges all edge types**, so over a dense link graph it returns
  almost everything; narrow it with \`edgeType=succeeded_by\` (or another structural
  field). \`impact\` is the bounded counterpart — direct dependents only — reach for
  it when you want a signal-bearing shortlist rather than the full closure.
- **\`blocked\` is derived, not authored.** The builder synthesizes \`blocked_by\`
  edges for any in-progress doc (open/draft/proposed) linked to an ADR
  that is itself not yet accepted. It is a *candidate* shortlist — confirm by
  reading the pair, since a link is not always a true dependency.
- **Synthesized edges are invisible to every other command.** Those same
  \`blocked_by\` edges are excluded from \`ancestors\`, \`descendants\`, \`impact\`,
  \`orphans\`, \`clusters\`, \`centrality\`, \`path\`, and \`components\`. So "no path
  between A and B" means *no authored path* — a synthesized dependency may still
  connect them. To see them in a traversal, name the type:
  \`query_graph(impact, id=X, edgeType=blocked_by)\`. There is no such override for
  \`clusters\`/\`centrality\`/\`path\`/\`components\`, which never traverse them.

## Default workflow

1. **Find** — \`search\` (fuzzy, content) or \`list_documents\` (structured filter).
2. **Read** — \`read_document\` by ID for the governed text and frontmatter.
3. **Expand** — \`query_graph\` to follow relationships and assess impact.

## Currency: superseded results

\`search\` does not hide superseded or archived documents — a stale decision can still
match a query. When a hit is no longer current, its result line is annotated with the
**set** of current successors, e.g. \`(adr, superseded → current: ADR-PROJ-0042,
ADR-PROJ-0043)\`, and \`read_document\` shows them on the document itself. The set follows
\`succeeded_by\` past successors that are themselves superseded, so it is the live
frontier, not the next hop — and when a document was split across several successors,
none of them carries the whole of what it replaced. Read **every** ID listed before
concluding you have the current position; rely on a superseded document only for history.

## Graph freshness

\`query_graph\` reads a materialized graph that can lag the source files. Call
\`query_graph(status)\` first; if it reports not-fresh, the build is stale. Only the
internal server can \`rebuild_graph\` — as a read-only/external consumer you cannot,
so when the graph is stale, cross-check key IDs directly with \`search\` and
\`read_document\` rather than trusting traversal output.

Two follow-on skills go deeper:

- \`interpreting-decisions\` — how to trust a document based on its status and
  how to traverse links without following stale ones.
- \`reporting-issues\` — what to do when source docs are wrong, conflicting, or
  unsupported.

${SOURCING_RULES}`,
};
