---
name: build-okf-bundle
description: >
  Synthesize a consumer-scoped Open Knowledge Format (OKF v0.2) knowledge bundle — distilled
  current-state concept pages derived from ADRs, RFCs, EVIDs, and wiki pages — validate it,
  and stage it under output/okf/ for hand-off to a consumer outside the MCP boundary.
  Use ONLY on an explicit export request: "build an OKF bundle", "export knowledge for
  <consumer>", "ship a knowledge bundle on <topic>". Do NOT trigger on topic adjacency —
  working on a topic the corpus covers is not a request to bundle it.
  NOT FOR: onboarding a repo that CAN mount the MCP server (use generate-kb-activation),
  authoring or editing source documents (use maintain-source), authoring long-form
  deliverable documents (use author-output-document), whole-corpus export or any engine
  change (out of scope), or importing external OKF bundles (imports need their own
  decision and route through the gated intake, never a direct write).
---

# Build OKF Bundle

Derive a human-approved set of **synthesized, current-state concept pages** from the
corpus and ship them as one Open Knowledge Format v0.2 bundle — a portable, derived,
read-only hand-off for a named consumer. A bundle distills what holds *now*; it is never
a copy of internal decision records, and superseded or in-flux decisions never travel.
Standing constraints, all binding: export only, derived and regenerable, honesty note in
every bundle, never inside any published package.

The derivation contract lives in [okf-v02-mapping.md](./references/okf-v02-mapping.md) —
the single source of truth for the concept model, frontmatter, link rules, and the
honesty note. Do not improvise; if the spec has moved, re-pin the reference file first.

4-phase workflow: **Scope & select → Synthesize → Validate → Ship**

**Inputs:** consumer name, topic, one or more initiative slugs. Derived: bundle slug
(`<consumer-or-topic>-<yyyy-mm>`).

---

## Phase 1: Scope & select

**Purpose:** Fix the concept cut and its sources, behind a human gate.

### Steps

1. Search the corpus for the topic: `search` (per initiative), `query_graph` around the
   strongest hits, `list_documents` by the topic's tags, and the wiki
   (`wiki/<initiative>/`) where present.
2. **Resolve to current state.** Follow supersession to the live winner of every thread;
   superseded, rejected, and archived documents are never sources. Open/draft material is
   excluded by default — list it separately so the operator can opt a concept in as
   `draft`.
3. Cut the material into **concepts** — one page per rule, architecture, standard, or
   procedure the consumer needs. Build the **concept manifest**: concept title · type ·
   the source documents (IDs) that feed it · one-line scope. List exclusions with
   reasons (superseded threads resolved, open items left out).
4. 👤 **Operator approves the manifest.** It binds — nothing outside it is synthesized,
   and every listed exclusion stands unless the operator overrides it.

### Exit criteria

Approved concept manifest (concept → sources map); bundle slug fixed; consumer named.

---

## Phase 2: Synthesize

**Purpose:** Write the concept pages from their sources, mechanically following the contract.

### Steps

1. Read every source document in full (`read_document`; wiki pages via file read).
2. Write one concept file per manifest row under `output/okf/<bundle-slug>/` —
   frontmatter, body rules, filename, and links exactly per
   [okf-v02-mapping.md](./references/okf-v02-mapping.md): synthesized prose stating the
   current rule, concrete values carried exactly, no ADR genre, no engine IDs in bodies
   (unless opted in), closing `Sources:` line by title. Multi-initiative bundles use one
   subdirectory per initiative slug; single-initiative bundles stay flat.
3. Write the reserved files: root `index.md` (frontmatter `okf_version` only; body =
   bundle listing + the honesty note) and `log.md` (generation record: build date,
   consumer, approved manifest, **per-concept source-document trace**, exclusion list,
   spec version checked).

### Exit criteria

Every manifest row has exactly one concept file; both reserved files exist.

---

## Phase 3: Validate

**Purpose:** Prove the bundle is conformant, current-state, and graph-intact before anyone sees it.

### Steps

1. **Spec check:** fetch the spec at HEAD (URL in the contract). If the declared version
   is not the pinned one, **STOP** — report the drift; re-pin before shipping anything.
2. **Conformance (spec §11):** every `.md` has parseable YAML frontmatter; every
   frontmatter block has a non-empty `type` and explicit `status`; reserved files follow
   §8.
3. **Graph (house rule, stricter than §11):** every emitted markdown link resolves inside
   the bundle; no path escapes the bundle root; zero `[[wikilink]]` syntax.
4. **Synthesis rules:** no ADR genre leaked (headings, banners, challenge text); no
   engine IDs in concept bodies unless opted in; no concept states a superseded rule as
   live; every exclusion is logged with its reason.
5. Produce the validation report into `log.md`: pass/fail per check.

### Exit criteria

All checks pass; validation report written into `log.md`.

---

## Phase 4: Ship

**Purpose:** Hand off only what the operator has seen.

### Steps

1. Present the validation report and the bundle tree.
2. 👤 **Operator confirms content and destination.** Default: the bundle stays at
   `output/okf/<bundle-slug>/` for the operator to deliver (zip, copy, or repo of their
   choice). Delivery beyond the workspace is the operator's act, not this skill's.
3. Never add the bundle to the npm package `files` or any published artifact set.

### Exit criteria

Operator has accepted the bundle, or has named the fixes — rerun from the phase the fix
belongs to. A rejected bundle is deleted, never hand-edited.

---

## Notes

- **Regenerate, never patch.** A bundle is a derived artifact like the generated wiki
  layer. When the corpus moves, rebuild from the manifest; hand-edits make the bundle lie
  about its source.
- **The contract file is the contract.** Spec churn is absorbed by re-pinning
  `references/okf-v02-mapping.md` — one file, then rebuild. Engine and schema stay
  untouched.
- **Record the decision.** Shipping bundles to a consumer is a corpus decision: record it
  with `maintain-source` (an ADR naming the consumer and accepting the fidelity loss),
  so the surface does not arrive as an unremarkable commit.
