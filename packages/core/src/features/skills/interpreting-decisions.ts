import type { Skill } from "./types.js";
import { SOURCING_RULES } from "./shared.js";

export const interpretingDecisions: Skill = {
  name: "interpreting-decisions",
  description:
    "How to trust and combine documents: status semantics, which links to follow, how to traverse supersession chains, and how to resolve apparent conflicts.",
  keywords: [
    "status",
    "accepted",
    "superseded",
    "draft",
    "links",
    "succeeded_by",
    "refined_by",
    "precedence",
    "conflict",
    "trust",
    "which is current",
    "stale",
  ],
  body: `# Skill: Interpreting decisions

A document's text is only half the story. Its **status** tells you whether to
trust it, and its **links** tell you what else you must read. Apply this before
acting on any ADR/RFC.

> The exact status and link values are configured per workspace. The set below
> is the common model; if a workspace defines others, the same reasoning
> applies — trust current/governed states, treat replaced or rejected ones as
> history, and follow links toward what governs now.

## Trust by status

**ADRs:**

| Status | Trust |
| --- | --- |
| \`accepted\` | Governed and current. Act on it. |
| \`proposed\` | Direction is forming but not yet binding. Note it; do not treat as settled. |
| \`draft\` | Work in progress. Informational only. |
| \`blocked\` | Decision is stalled on a dependency. Not current guidance. |
| \`rejected\` | Explicitly decided against. Do **not** apply. |
| \`superseded\` | Replaced. Do not apply — follow \`succeeded_by\`. |
| \`archived\` | Retired. Do not apply. |

**RFCs:** \`draft\` → \`open\` (under discussion) → \`resolved\` (an ADR settled it —
the ADR asserts \`resolves\`, so find it with \`find_references\`) or \`rejected\`.
\`accepted\` is rare — treat it like an accepted ADR (governing).

**Evidence:** \`draft\` or \`documented\`. EVIDs back claims in ADRs/RFCs; weight a
decision more heavily when it links \`documented\` evidence.

> Rule of thumb: if a search returns a \`superseded\`, \`rejected\`, or \`archived\`
> document, it is history, not guidance. Find the current one.

## Following links correctly

Four frontmatter fields. Only \`succeeded_by\` changes what governs.

| Field | What it means | Follow it? |
| --- | --- | --- |
| \`links\` | Flat, untyped list of connected documents — no direction, no type. | Optional context; a target is evidence only if its own \`doc_type\` says so. |
| \`succeeded_by\` | Something replaced, absorbed, or partly overtook this doc. | **Yes** — with \`status\`, below. |
| \`resolves\` | Asserted by an ADR: it settled that RFC. | Yes, for the question behind the decision. |
| \`refined_by\` | Asserted by the **older** doc: a newer one adds detail; the older still stands. | Read both. |

\`succeeded_by\` + \`status\` is the whole supersession rule:

- live status (\`accepted\` / \`documented\`) → **partially** superseded; still authoritative, read both.
- \`superseded\` / \`archived\` → retired; go to the successor, carry nothing forward but history.

**Scope lives in the body banner** — which part went stale, and whether content
was absorbed or the decision reversed. That is deliberate: the field is the
flag, the prose is the scope. Read the banner.

**\`succeeded_by\` is one hop**, never a pointer to the latest version:
\`EVID-PROJ-0006 → EVID-PROJ-0010 → EVID-PROJ-0015\` must be walked transitively
until you reach a document with no \`succeeded_by\`.

## Assembling full context with the graph

For a decision that matters, do not read it in isolation:

- \`query_graph(ancestors, id=X)\` — what X depends on / builds upon.
- \`query_graph(descendants, id=X)\` — what builds on X, transitively (the full blast radius if X changes).
- \`query_graph(impact, id=X)\` — the direct dependents of X (immediate, one hop).

This surfaces the chain of decisions and the evidence behind them.

## Resolving apparent conflicts

When two documents seem to disagree, resolve in this order:

1. **Status** — an \`accepted\` ADR outranks a \`draft\`/\`proposed\`/\`rejected\` one.
2. **Supersession** — a retired document loses to its \`succeeded_by\` successor.
   If it is still live, it is only partially superseded: the banner, not
   recency, says which of the two owns the disputed part.
3. **Specificity** — a \`refined_by\` successor adds detail without overturning.

If two **currently governed** (e.g. both \`accepted\`) documents still contradict
each other, that is a genuine contradiction in the source. Do not silently pick
one — see the \`reporting-issues\` skill and file a contradiction report.

\`query_graph(contradictions)\` can help you *find* candidates, but it flags
structural smells (e.g. an active doc pointing at a superseded one), not proven
semantic conflicts — read both documents before deciding it is reportable.

${SOURCING_RULES}`,
};
