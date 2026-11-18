# Expansion Policy

How far to traverse from the entry set, and what to prune. This is the durable part of the
procedure — deliberately a policy, not a map of where things live, because a map decays and a policy
does not.

---

## Why traversal needs a policy at all

`links` is untyped. `A —links— B` says the author put B next to A and nothing else: not whether B is
a prerequisite, a composition partner, an alternative, a restatement, or a genuine conflict. There is
no edge label to consult, and no "precise" edge to prefer over a loose one — every general edge is
the same edge.

That is the whole reason expansion needs a policy. You cannot decide what to traverse by looking at
what you are traversing. The information that discriminates lives at the **endpoint**:

| What you read | What it tells you |
| ------------- | ----------------- |
| the target's `doc_type` | whether the thing on the other end is a decision, an open question, or a measurement — the edge never says |
| the target's `status` | whether it governs, is forming, or is history — and therefore whether it can ground anything |
| the target's degree | whether expanding through it costs you the corpus (see rule 2) |

And untyped adjacency degrades fast breadth-first:

| Depth | What you get |
| ----- | ------------ |
| hop 1 | A precise, readable set — the author's own declared neighbourhood |
| hop 2 | A coin flip — useful through leaf nodes, noise through hubs |
| hop 3 | Effectively "read everything" — on a dense corpus this reaches over half the documents |

The blow-up is not gradual. It is driven by **hubs**: a single high-degree document sitting inside
hop-1 imports its entire neighbourhood at hop-2. One hub is the difference between a set you can
read and a set you cannot.

"Follow the reference chains" is therefore not a procedure. The procedure is the expansion and
pruning policy below.

---

## The rules

### 0. The structural fields are not part of the budget

Three top-level fields do carry a claim, and they are followed at any depth, before any hop counting:

| Field | Claim | Why it is not optional |
| ----- | ----- | ---------------------- |
| `succeeded_by` | something replaced, absorbed, or partly overtook this document | A set holding the retired document without its successor is **wrong**, not small. It records one hop — walk it until a successor has none, and read every branch when it fans out |
| `resolves` | this decision settled that open question | It is the recorded history of the axis you are mapping: the question that was open, and what closed it |
| `refined_by` | a newer document adds detail; this one still holds | Both are live. Reading one is reading half a position |

Reverse links are never authored — the graph synthesizes them — so the inbound side of each of these
comes from `find_references` or `query_graph`, never from reading the newer document's frontmatter.

One case to read carefully: `succeeded_by` present with a **live** status (`live: true` in `get_config`)
is a *partial* supersession. Both documents govern, and only the older one's body banner says where
the line falls. Take both into the working set and take the banner with them.

### 1. Hop-1 always

Take the full hop-1 neighbourhood of every seed. This is the set the corpus authors deliberately
declared, and it is cheap.

`query_graph` with `command: "impact", id: "<seed>"` is bounded to depth 1 by default, which makes it
the right primitive. `find_references` gives the inbound side.

### 2. Hop-2 only through non-hubs

Before expanding any hop-1 node, ask whether it is a hub.

**Determining degree.** There is no degree command on the MCP surface. Two workable substitutes:

- `query_graph` with `command: "centrality"` — PageRank over the source layer, ranked high to low.
  Not identical to degree, but on a link-dense graph the top of the ranking and the high-degree set
  overlap heavily. This is the portable option.
- Count neighbours directly in `graph.json` when exact degree matters. The file is a plain
  `{meta, nodes, edges}` document; counting how many edges name a given ID is a few lines.

**Hub handling.** A hub is *read* — it is usually load-bearing and often the most informative
document in the set — but never *expanded through*. Its own neighbours do not enter the working set
unless another, non-hub path also reaches them.

### 3. Never hop-3 blind

A third hop is legitimate only along a specific named path with a stated reason ("EVID-PROJ-0031
cites a benchmark that only DEC-PROJ-0012 interprets"). Blanket hop-3 is not research; it is reading
the corpus in a slow order.

### 4. Record the frontier

Every document you saw and chose not to expand goes into the brief's Coverage section with its
reason. This is the rule that makes the brief auditable: an unrecorded prune is indistinguishable
from an oversight, and a reader has no way to tell a deliberate boundary from a miss.

Prune reasons worth naming:

| Reason | Meaning |
| ------ | ------- |
| `hub` | High degree; read as context, not expanded through |
| `off-boundary` | Outside the decision boundary set in Phase 1 |
| `saturated` | Reached, but its claims already appear in the working set |
| `inadmissible` | A provisional decision (in its type's first status), a decision in a status that isn't `live` with no successor to walk (such as `rejected`), a plan, or a report — cannot ground a claim |
| `stale` | In a status that isn't `live`, and its `succeeded_by` chain was walked — the live tip is in the set instead |

Note that `stale` is a prune of the *document*, never of the edge that reaches it: rule 0 still
applies, and the successor must be in the set before the original can be dropped.

---

## Cross-initiative edges

Do not filter the traversal to one initiative by reflex. `links` entries routinely bridge
initiatives, and they are often the highest-value hits precisely because the two initiatives use
different tag vocabularies for the same idea — the edge is the only thing that connects them.

Scope by initiative when the *decision* is scoped to one initiative. Do not scope the *search*
that way, or the vocabulary gap stays invisible.

---

## Saturation

Stop when new documents stop yielding new **claims** — not when a document count is reached.

Track claims, not documents. A working set of six documents that each add a distinct claim is not
saturated; a set of twenty where the last eight restate the first twelve is. If you stop for any
reason other than saturation — budget, boundary, an unexpanded frontier that looks expensive — name
that in the Coverage section rather than presenting the result as complete.

---

## Worked shape

```
Decision question: how should retry backoff be configured for outbound calls?
Boundary: not retry *budgets*; not circuit-breaking.

Entry
  lexical      search "retry backoff"          → DEC-PROJ-0012, EVID-PROJ-0031, EVID-PROJ-0044
  structural   tags [topic/reliability]        → DEC-PROJ-0012, DEC-PROJ-0028
  topological  centrality (initiative-scoped)  → DEC-PROJ-0005 (rank 2 — hub)
  seeded       impact DEC-PROJ-0012            → EVID-PROJ-0031, DEC-PROJ-0028, DEC-PROJ-0005

  symmetric difference: EVID-PROJ-0044 found only by lexical search — tagged
    topic/networking, not topic/reliability. Vocabulary gap. → flag in Coverage.

Expansion
  hop-1 of DEC-PROJ-0012, DEC-PROJ-0028         → in
  DEC-PROJ-0005                                 → read as context, NOT expanded (hub)
  hop-2 via EVID-PROJ-0031 (leaf)               → EVID-PROJ-0052 in

Frontier (recorded, not expanded)
  DEC-PROJ-0005 neighbourhood  — hub
  DEC-PROJ-0019                — off-boundary (circuit-breaking)
  DEC-PROJ-0003                — stale (superseded by DEC-PROJ-0028, which is in the set)
```
