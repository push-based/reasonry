import type { Skill } from "./types.js";
import { SOURCING_RULES } from "./shared.js";
import { initialStatusOf, settledStatuses, trustTable, typesTable } from "./render.js";

export const corpusNavigation: Skill = {
  name: "corpus-navigation",
  description:
    "Read this first: how the corpus is organized, which tool answers which question, how far to trust a document by its status, which links to follow, and the rules for consulting the knowledge base.",
  keywords: [
    "navigation",
    "getting started",
    "where to look",
    "doc types",
    "status",
    "trust",
    "superseded",
    "links",
    "succeeded_by",
    "conflict",
    "which is current",
    "wiki",
  ],
  body: config => `# Skill: Navigating the documentation corpus

Read this before you work against this knowledge base. It says what exists, which tool
answers which question, and how far to trust what you find. The types and statuses in this
text are this workspace's own, read from its configuration.

## Two kinds of content

- **Source documents: the governed record.** Decisions, questions, evidence, the living
  reference documents (charter, context, plan), and agent-filed reports. People review
  them. Treat them as the source of truth.
- **Wiki pages: generated summaries.** IDs start with \`wiki/\`. A wiki page is a fast way
  in, but it loses detail. Never rely on a wiki page alone for a governed fact: confirm it
  against the source documents in its \`sources\`.

## How a workspace is organized

Documents are grouped into **initiatives**, one folder each. \`get_config\` returns the
workspace configuration: the document types with their ID rules and statuses, and the list
of initiatives. \`get_config\` with \`initiative\` adds that initiative's manifest, including
its tag vocabulary. Read the values there instead of assuming them.

${typesTable(config)}

\`<PREFIX>\` is the initiative's prefix from its manifest. Wiki IDs look like
\`wiki/<initiative>/<page>\`. Never invent an ID: get it from \`search\` or \`list_documents\`.

## Trust by status

A status is **live** when the document still governs. A document in a status that isn't
live is history.

${trustTable(config)}

An open question is settled by the decision that names it in \`resolves\`: find that decision with
\`find_references\`. If a search returns a document that isn't live, it's history, not
guidance. Find the current one.

## Routing: question, tool, document

| You want to know | Start with | Then |
| --- | --- | --- |
| Is there a decision about X? | \`search("X")\` | \`read_document\` on the top hit |
| Every settled decision | \`list_documents(doc_type=decision, status=${settledStatuses(config, "decision").replace(/`/g, "")})\` | \`read_document\` |
| The full text of a known ID | \`read_document(id)\` | — |
| Everything that builds on a decision, transitively | \`query_graph(descendants, id=...)\` | \`read_document\` on each |
| What builds on it directly | \`query_graph(impact, id=...)\` | — |
| What a decision rests on | \`query_graph(ancestors, id=...)\` | \`read_document\` on each |
| Which decisions carry the most weight | \`query_graph(centrality)\` | \`read_document\` on the top-ranked |
| How two documents connect | \`query_graph(path, id=A, target=B)\` | read the chain |
| What links to an ID | \`find_references(id)\` | \`read_document\` on each citer |
| Settled decisions without a wiki page, or documents nothing links to | \`query_graph(coverage)\`, \`query_graph(orphans)\` | triage the gaps |
| Evidence that converges without a decision | \`query_graph(clusters, type=evidence, without_type=decision)\` | read the cluster |
| Where governed documents conflict | \`query_graph(contradictions)\` | read **both** before concluding |
| Work blocked on an unsettled decision | \`query_graph(blocked)\`, \`query_graph(gating)\` | settle the gating decision first |
| Whether the graph is current | \`query_graph(status)\` | see Graph freshness |
| A quick orientation on a topic | \`search\` for a \`wiki/\` page | confirm against its sources |

## Following links correctly

Four frontmatter fields link documents. Only \`succeeded_by\` changes what governs.

| Field | What it means | Follow it? |
| --- | --- | --- |
| \`links\` | A flat, untyped list of connected documents: no direction, no kind. | Optional context. A target is evidence only if its own \`doc_type\` says so. |
| \`succeeded_by\` | Something replaced, absorbed, or partly overtook this document. | **Yes**, with the status, as follows. |
| \`resolves\` | Written by a decision: it settled the listed open question. | Yes, for the question behind the decision. |
| \`refined_by\` | Written by the older document: a newer one adds detail, and the older still holds. | Read both. |

\`succeeded_by\` and the status together are the whole supersession rule:

- A live status means the document is **partly** superseded. It still governs; read both.
- A status that isn't live means the document is retired. Go to the successor.

The banner under the frontmatter says which part went stale and why. \`succeeded_by\` is
one hop, never a pointer to the latest version: walk it until you reach a document with no
\`succeeded_by\`.

Links carry no kind, so \`descendants\` follows all of them and over a dense graph returns
almost everything. Narrow it with \`edgeType=succeeded_by\`, or use \`impact\` for the direct
dependents only.

\`blocked\` and \`gating\` report derived \`blocked_by\` edges: a document in its initial
status, such as a decision in ${initialStatusOf(config, "decision")} or an open question in
${initialStatusOf(config, "question")}, linked to a decision that is still in
${initialStatusOf(config, "decision")}. A derived edge is a candidate, not a fact: read the pair.
Every other command ignores derived edges unless you pass \`edgeType=blocked_by\`, so "no
path between A and B" means no authored path.

## Resolving apparent conflicts

When two documents seem to disagree, resolve in this order:

1. **Status.** A settled decision (${settledStatuses(config, "decision")}) outranks one in
   ${initialStatusOf(config, "decision")} or one that isn't live.
2. **Supersession.** A retired document loses to its successor. If it's still live, it's
   only partly superseded: the banner, not the date, says which document owns the disputed
   part.
3. **Specificity.** A \`refined_by\` successor adds detail without overturning.

If two settled documents still contradict each other, the source has a real contradiction.
Don't pick one: file a contradiction report (see \`reporting-issues\`).
\`query_graph(contradictions)\` finds candidates, a settled document linked to a retired
one, not proven conflicts. Read both documents first.

## Currency: retired results

\`search\` doesn't hide retired documents. A result that isn't live is annotated with its
current successors, such as \`(decision, <status> → current: DEC-VT-0042, DEC-VT-0043)\`, and
\`read_document\` shows them too. The set follows \`succeeded_by\` past successors that are
themselves retired, so it's the live frontier. When a document was split across several
successors, none carries all of it: read every ID listed.

## Graph freshness

\`query_graph\` reads a built graph that can lag the files. Call \`query_graph(status)\`
first. If the graph isn't fresh, the Keeper server's \`rebuild_graph\` rebuilds it. On the
Reader server you can't rebuild it: confirm key IDs with \`search\` and \`read_document\`
instead of trusting a traversal.

## When you consult the knowledge base from another project

These rules hold for an agent whose work the knowledge base governs:

- **Ground the task first.** Treat the task as ungrounded until the knowledge base has
  answered it. If a search returns nothing, weak matches, or a retired document, search
  again from another angle (the concept, the mechanism, a synonym), not the same words
  reworded. Say the knowledge base is silent only after distinct angles come back empty,
  and name them.
- **Read the governing document itself,** not just its title in a result list.
- **Don't edit the knowledge base.** When the code and the knowledge base disagree, or a
  document looks unsupported or self-contradictory, file it with \`report_issue\` (see
  \`reporting-issues\`).
- **Settled decisions win.** When the knowledge base disagrees with your plan, the
  existing code, or your training, follow its settled decisions. Don't quietly follow the
  code.
- **Follow the current version.** If a result is retired or names a current successor,
  follow it. If the code contradicts the knowledge base, work to the knowledge base's
  version and report the disagreement.
- **Name your source.** When a document governs what you produce, say in your answer which
  document you relied on.

More skills: \`reporting-issues\` for filing a report, and on the Keeper server
\`corpus-maintenance\` before you change the corpus.

${SOURCING_RULES}`,
};
