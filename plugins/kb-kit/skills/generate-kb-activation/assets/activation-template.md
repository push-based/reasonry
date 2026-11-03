---
inclusion: always
description: "When and how to consult the connected knowledge base (docs-mcp-external) before acting, and the read-only boundary. The 'Knowledge base context' block is generated per repo."
---

# Ground your work in the connected knowledge base

> This repo is connected to an authoritative knowledge base through the `docs-mcp-external`
> MCP server. Before working in its domain you **must** consult it — query the KB; do not
> answer from training knowledge. This file defines **when** to consult it, **how**, and the
> read-only boundary. The per-repo specifics live in **Knowledge base context** at the bottom.

---

## When to consult the KB — mandatory

**KB-01.** Before doing any of the following in the KB's domain (see **Knowledge base context**), consult the KB **first** and ground the work in what it says. Do not proceed on assumptions:
- implementing or changing a feature, component, API, schema, or configuration the KB may govern;
- making or revisiting an architectural or convention decision — defaults, naming, file/module structure, dependency direction, tokens, or contracts;
- answering a "why is it this way" or "what is the rule for X" question in the domain;
- relying on internal/training knowledge that the KB could override.

**KB-02.** Treat the task as ungrounded until the KB has actually answered it. If a search returns nothing, only weak matches, or a superseded entry, reformulate before concluding — vary the *angle* (the concept, the mechanism, a synonym, an adjacent term), not just the wording. Claim the KB is silent only after distinct angles come back empty, and say which you tried.

## How to consult it

**KB-03.** Call **`get_skill` first** — with no argument it returns the skill catalog and routes you to the navigation guide. Then query with `search`, `read_document`, `find_references`, and `query_graph`. Read the governing entry itself, not just its title.

## Read-only boundary

**KB-04.** Never edit the KB — the connection is read-only by construction. When code and the KB disagree, or something looks unbacked or self-contradictory, file it with **`report_issue`** (typed `drift` / `contradiction` / `missing-evidence`; dry-run by default). It proposes a report for the maintainers to triage; it never changes anything in the KB.

## Working with what the KB says

**KB-05 (precedence).** When the KB and your plan, the existing code, or your training knowledge disagree, the KB's accepted decisions win — follow them; do not silently follow the code.

**KB-06 (currency + drift).** If a result is flagged superseded or shows a current replacement, follow it to the current version. If the code contradicts the KB, proceed on the KB's version and file the disagreement via `report_issue` (KB-04) — never quietly conform the KB to the code.

**KB-07 (ground your answer).** When a KB entry governs what you produce, state in your response which entry you relied on, so the grounding is visible in the answer itself.

---

## Knowledge base context

<!-- GENERATED — one block per initiative this repo consumes. Do not hand-edit; regenerate. -->

- **Corpus (initiative slug):** `{{SLUG}}`
- **Domain — what work triggers KB-01:** {{DOMAIN}}
- **Trust filter (optional):** {{TRUST_FILTER}}

---

_Rule prefix `KB-*` — consumer-side activation policy for a connected docs-mcp knowledge base. Everything above **Knowledge base context** is invariant; the context block is generated per repo from the consumed initiative(s)._
