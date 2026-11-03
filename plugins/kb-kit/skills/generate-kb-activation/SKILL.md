---
name: generate-kb-activation
description: >
  Generate a filled consumer-side KB activation file (an always-on AGENTS.md-style rules stanza)
  from a bundled template, given one or more initiative slugs — the invariant KB-01..KB-07 rules
  plus a "Knowledge base context" block filled from each initiative's manifest and charter. Use
  when: onboarding a downstream repo to a connected docs-mcp knowledge base, scaffolding the
  "consult the KB" activation stanza, generating an AGENTS.md activation block for a consumer,
  wiring a new app repo to the KB. Triggers on phrases like "generate KB activation", "scaffold
  consumer activation", "make the activation file for <initiative>". NOT FOR authoring or editing
  the KB's own source documents, or hand-writing rules unrelated to KB consultation.
---

# Generate KB Activation

Produce a ready-to-commit consumer activation file that tells a downstream repo's agent to consult a connected knowledge base before acting. The invariant rules come from the bundled template; only the **Knowledge base context** block is filled — from each initiative you pass in.

3-phase workflow: **Resolve context → Fill template → Place output**

**Inputs:** one or more **initiative slugs** (the corpora the target repo consumes). Optional: the destination path for the generated file.

---

## Phase 1: Resolve corpus context

**Purpose:** Turn each initiative slug into the three values the template's context block needs.

### Steps

1. For each slug, read `source/initiatives/<slug>/initiative.json`. If a slug has no manifest, stop and report it — it cannot be a consumable corpus.
2. Derive the three values:
   - **Corpus (slug):** the slug verbatim.
   - **Domain — what triggers KB-01:** one line naming the *subjects* the KB governs. Synthesize it from the manifest `name`, the `topic/*` tag namespaces, and the initiative's `context/charter.md` summary. Name subject areas, not document types.
   - **Trust filter:** if the initiative's `tags` include any `provenance/*` value, propose "restrict search to owner-validated knowledge"; otherwise "none".
3. Do **not** copy vocabularies, ID prefixes, or the KB's rules into any value — those stay runtime-discovered, which is the whole point of the thin pointer.

### Exit criteria

Each slug has `{slug, domain-line, trust-filter}`.
👤 **Developer confirms the derived domain line(s)** — it is the one synthesized field; everything else is mechanical.

---

## Phase 2: Fill the template

**Purpose:** Produce the file content, leaving the invariant rules untouched.

### Steps

1. Read the template: [activation-template.md](./assets/activation-template.md).
2. Leave everything **above** `## Knowledge base context` verbatim — never edit KB-01..KB-07.
3. Replace the context block: substitute `{{SLUG}}`, `{{DOMAIN}}`, `{{TRUST_FILTER}}` with the Phase 1 values. For multiple initiatives, repeat the three-bullet block once per corpus.
4. Delete the `<!-- GENERATED … -->` comment from the output.

### Exit criteria

A complete file with **no** remaining `{{…}}` tokens and one context block per input initiative.

---

## Phase 3: Place the output

**Purpose:** Put the generated file where the consuming repo's agent will load it.

### Steps

1. Show the full generated file as a **dry-run preview**.
2. Determine the destination with the developer — typically the target repo's `AGENTS.md` (appended as a section) or an always-on rules file its harness loads. Do not assume a path.
3. 👤 **Developer confirms destination and content**, then write the file.

### Exit criteria

File written to the confirmed destination — or the preview delivered, if the developer only wanted the content. Never write before the Phase 3 confirmation.

---

## Notes

- **Single source of truth:** the template holds the invariant rules. If the activation policy itself changes, edit `assets/activation-template.md`, never a generated copy.
- **Only corpus identity varies.** Everything above the context block is invariant and discovered at runtime via the connected server, each initiative's `initiative.json`, and `get_skill`.
