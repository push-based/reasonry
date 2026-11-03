---
name: scan-cross-initiative-links
description: "Scan two or more side-by-side initiatives for the cross-initiative links that never formed, and propose them for human approval in batch. Finds document pairs across the boundary that share a concrete artifact — the same cited ID, a shared vocabulary alias, or a trustworthy cross-boundary cluster — routes conflicting accepted pairs out to contradiction handling, and applies only the links a human approves. Use when: two initiatives have merged into one repository, a corpus feels disconnected across initiatives, or a graph query stops at an initiative boundary it should cross. NOT FOR: same-initiative link hygiene (that is create/consolidate in maintain-source); connecting separately-hosted knowledge bases at query time (a separate, deferred concern); deciding which of two conflicting decisions wins (that is corpus-contradiction-auditor → maintain-source consolidate)."
argument-hint: "Two or more initiative slugs (or 'all'); optional signals / status_scope narrowing"
---

# Scan Cross-Initiative Links

Propose only. This skill finds cross-boundary edges and applies the ones a human approves; it never
auto-links. The one signal in the schema that means *a human decided these belong together* stays
that — a machine that bulk-writes `links` turns a strong signal into a weak one, and every graph query
is computed over `links`. The whole design exists to add edges without cheapening them.

The forcing case is a **merge**: two independently-grown initiatives land in one repository, each a
component the other never touches. This is their defined first move.

## The bar, in one place

A cross-initiative link is **appropriate** only when the pair shows a concrete shared artifact and is
complementary, not competing. The full operable test — the three admissible signals, the text-similarity
exclusion, and the conflict route-out — is [candidate-test.md](./references/candidate-test.md). The
scanner enforces it; this skill does not re-litigate it per pair.

Two numbers are fixed and non-negotiable at run time:

- **Cap: 5** proposals per document per sweep. Ranked by signal strength; the rest are dropped and counted.
- **Precision bar: 70%** accepted/total, measured against a labelled gold set before the skill is
  enabled in a deployment, and re-sampled on every live sweep. A sweep that scores below the bar is
  **discarded whole** — not cherry-picked. The gate, the gold set and the sample size are
  [precision-gate.md](./references/precision-gate.md).

## Step 1: Preamble

1. Resolve scope. Two or more initiative slugs, or `all` → every configured initiative. **One slug is
   an error** — there is no boundary to scan; stop and say so.
2. `query_graph(command: "status")`. If stale, `rebuild_graph` (no parameters) — the `cluster` signal
   depends on a fresh `graph.json`.
3. Confirm the gold set exists and its last score for this deployment (precision-gate.md). **No gold
   set, or a last score below 70% → do not sweep.** Report that the gate is not met and stop. Building
   or refreshing the gold set is the precondition, not an output of the run.

## Step 2: Scan

Dispatch the scanner. For two initiatives, one call. For `all` or several, dispatch **one call per
unordered initiative pair, in parallel** — the pairs are independent and the pair space is small.

> Dispatch the `cross-initiative-link-scanner` sub-agent with `initiatives: [<slug>, <slug>]` (and
> `status_scope` / `signals` if narrowed). It returns `proposals` — cross-boundary pairs that pass the
> candidate test, capped at five per document, each with its shared artifact as evidence — and `route_out` — both-
> accepted pairs whose claims look mutually exclusive. It writes nothing.

The scanner detects; you verify. Spot-check its evidence against the source before anything reaches a
human: open a sampled proposal's two documents and confirm the shared ID / alias / cluster is real.

## Step 3: Route conflicts out

The `route_out` set is not this skill's to resolve, and never becomes a link. For each entry:

> Dispatch the `corpus-contradiction-auditor` sub-agent with `mode: ids` and the pair, to confirm
> whether the claims truly conflict. A confirmed conflict is a supersession question — hand it to
> `maintain-source consolidate` (or `report_issue` as the tension backlog). Record it in the sweep
> summary so a routed pair is never silently dropped.

A merge whose output is mostly `route_out` and few `proposals` has answered the merge question for
itself: its disconnection was competing decisions, not missing edges. Report that finding plainly.

## Step 4: Precision gate

Run the surviving proposals through the gate before showing them to anyone. Sample K (precision-gate.md),
score accepted/total against the gold-set labels, and **if the sample is below the 70% precision bar,
discard the entire sweep** and report the score — do not present a filtered subset. A sweep that falls
below the precision bar signals its precondition drifted, not a batch to salvage.

## Step 5: Human approval

Present the surviving proposals as one batch, grouped by document, each line showing: the two IDs and
initiatives, the signal(s) that fired, the concrete evidence, and the one-line shared subject. The
human approves, rejects or defers **per proposal**. Nothing is applied without an explicit yes.

Never pre-select "approve all". The batch is a review surface, not a formality — bulk-approving without
reading is exactly how the `links` signal degrades.

## Step 6: Apply and record

**Apply — for each approved proposal only:**

1. Add the edge **both ways** — `b.id` into `a`'s link field and `a.id` into `b`'s — via the
   maintain-source link-edit path. Links are flat and untyped: an ID in the list, no type, no on-edge reason.
2. `rebuild_graph` once, after all approved edges are written, so the graph reflects the new edges.
3. `validate --target xrefs` to confirm no edge landed broken.

**Record — always**, even when nothing was approved or the sweep was discarded at Step 4. Write one
**sweep summary** to the changelog of each initiative in scope: the date, the scope, the counts
(proposed / approved / routed-out), the gold-set score, and whether the sweep applied or was discarded.
This is the "sweep summary" Step 3 appends its routed-out pairs to. Provenance lives in the changelog,
never on the edge (the schema carries no edge annotation) — it is how a later reader knows an edge came
from an approved sweep rather than an author's hand, and how a wholly-routed or discarded sweep still
leaves a trace instead of vanishing.

## What this skill does not touch

- **The forward flow.** Making *new* documents born connected is a create-mode change, not this. This
  skill works the corpus already written.
- **Same-initiative links.** Out of scope by construction; the scanner rejects them.
- **Retrieval-time joining of separate repositories.** A separate, deferred effort — acquisition and
  hosting of a shared corpus, not this skill's subject.
