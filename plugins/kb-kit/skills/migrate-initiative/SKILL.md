---
name: migrate-initiative
description: >
  Bring an initiative authored against an older docs-mcp schema up to the current shape, using the
  standalone migrators in scripts/ — frontmatter link-schema, body de-pathing, and manifest recovery.
  Use when: onboarding a corpus from an older deployment, a document still carries the typed `links:`
  mapping or a top-level `superseded_by:` scalar, body links hardcode status-folder paths, an
  initiative arrives with no valid initiative.json. Triggers on phrases like "migrate this
  initiative", "bring this corpus up to the current schema", "run the link-schema migrator",
  "de-path the body links". NOT FOR: authoring or editing documents (use maintain-source), changing
  the schema itself, or moving documents between initiatives.
argument-hint: "Absolute path to the corpus root (the directory containing every initiative folder), e.g. ~/old-deployment/source/initiatives"
---

# Migrate Initiative

Migrates a corpus written against an older schema into the shape the current engine reads. Both migrators are dry-run by default and produce a full report before they write.

## What gets migrated

| Surface           | Migrator                          | From → To                                                                                                     |
| ----------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Frontmatter links | `scripts/migrate-link-schema.mjs` | ten-type `links:` mapping + `superseded_by:` scalar → flat `links: []` plus top-level `succeeded_by` / `resolves` / `refined_by` |
| Body links        | `scripts/depath-body-links.mjs`   | `[ADR-PROJ-0034](../decisions/accepted/ADR-PROJ-0034-….md)` → bare `ADR-PROJ-0034`                                   |
| Manifest          | `recover_initiative` MCP tool      | missing or corrupt `initiative.json` → reconstructed from the charter and observed tags                        |

The two scripts touch disjoint surfaces — one writes frontmatter and never bodies, the other writes bodies and never frontmatter — so order does not matter. Run link-schema first: it is the one that can refuse a document and demand a decision.

4-phase workflow: **Scope → Dry run and triage → Execute → Reconcile**

**Inputs:** an absolute path to the corpus root. Optional: a report destination.

---

## Phase 1: Scope and preflight

**Purpose:** Fix what gets scanned, and make the write reversible before anything writes.

### Steps

1. Resolve the **corpus root** — the directory whose descendants include *every* initiative folder, normally `<deployment>/source/initiatives`. Initiatives are discovered structurally, by finding `initiative.json`, so pointing at a deployment root works too.

   ⚠️ **Scan the whole corpus, never a single initiative.** Two computations are global. Succession folds run cross-file: `links.supersedes` and `links.absorbs` on document B contribute to target A's `succeeded_by`, and A may live in another initiative. `resolved_by` pairing is corpus-wide: an entry counts as UNPAIRED when its target is simply absent from the scan. A narrowed root therefore drops real successions *and* manufactures false refusals, both silently.

2. Confirm the target repo is a git checkout with a clean tree. `--execute` writes in place; git is the only undo. Stop and say so if the tree is dirty.

3. Run **kb-template's** copy of the scripts against the other repo's path. Do not copy the scripts into the old repo: Node resolves `gray-matter` from the script's own location, so an absolute script path works from any working directory.

4. Self-test both migrators. Neither touches a corpus in this mode.

   ```bash
   node /abs/path/to/kb-template/scripts/migrate-link-schema.mjs --self-test
   node /abs/path/to/kb-template/scripts/depath-body-links.mjs --self-test
   ```

### Exit criteria

Corpus root fixed and confirmed to cover every initiative, target tree clean, both self-tests green.

---

## Phase 2: Dry run and triage

**Purpose:** Get the whole report, and resolve what the migrator refuses to decide.

### Steps

1. Run both without `--execute`:

   ```bash
   node /abs/path/to/kb-template/scripts/migrate-link-schema.mjs <corpus-root> --report /tmp/migrate-link-schema-report
   node /abs/path/to/kb-template/scripts/depath-body-links.mjs <corpus-root>
   ```

   Pass `--report` (a base path — the `.json` and `.md` extensions are added) or the byproducts land at `<corpus-root>/../../`, which is the target repo's root. `depath-body-links.mjs` has **no** `--report` flag; its `depath-report.json` always lands there, so plan on deleting or ignoring it.

2. **Exit code 2 is a triage signal, not a crash** — `migrate-link-schema.mjs` exits 2 when any document was refused, 0 when none was.

3. Read the markdown report and work these sections:

   | Section                       | What it means                                                                                                                                                    | What to do                                                                             |
   | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
   | `needsHumanDecision`          | A `links.resolved_by` entry names a target carrying no forward `resolves`. Inverting would invent an edge, dropping would lose one — so the whole document is refused and left byte-identical | Per entry: add `resolves` on the target, or delete the bogus key. Then re-run           |
   | documents refused as unsafe   | Stray sub-key under `links:`, unparseable frontmatter, non-scalar `superseded_by:`, or no anchor line to splice against                                            | Fix by hand — the migrator refuses rather than guessing                                 |
   | `depends_on` dropped          | The field has no successor in the new schema. Every entry is logged, never silently discarded                                                                     | Confirm the loss is acceptable, or re-express the edge in `links` first                 |
   | comments needing a human      | A comment naming a field that ceases to exist is stale by construction                                                                                            | Rewrite or delete it before executing                                                   |
   | mixed succession kinds        | One document flattens two *different* relations (reversal, absorption, partial supersession) into a single `succeeded_by`                                          | Confirm the distinction is not load-bearing                                             |
   | `## Links` body sections      | Reported, never removed — it is prose, not a field                                                                                                                | Decide separately, after the migration                                                  |

4. 👤 **Developer approves the dry-run report.** Do not execute while `needsHumanDecision` entries are unresolved — those documents get refused again and silently skipped, and the run will look successful.

### Exit criteria

Every refusal either fixed at the source document or explicitly accepted as a skip, with the skipped IDs named back to the developer.

---

## Phase 3: Execute

**Purpose:** Apply the already-computed splices and prove they converged.

### Steps

1. Re-run each migrator with `--execute`, same root, same report path.
2. **Verify idempotence:** run each one dry again. `filesChanged` must be 0 — refusals stay refused, everything else reports as already migrated. A non-zero change count on the second pass means the transform is not converging: stop and diagnose, do not re-run.
3. `git diff` the target repo and check the split held. The link-schema diff must show **zero** body changes; the depath diff must show **zero** frontmatter changes. Anything else is a migrator bug, not a surprise to accept.

### Exit criteria

Both migrators idempotent on re-run, and the diff confined to the surface each one owns.

---

## Phase 4: Reconcile

**Purpose:** Make the engine agree that the migrated edges exist.

### Steps

1. For any initiative with a missing or corrupt `initiative.json`, call `recover_initiative` (dry-run first). It derives `adr_prefix` from the charter and proposes a tag vocabulary from tags observed across the initiative's documents, and refuses to overwrite a valid manifest.
2. Call `rebuild_graph`.
3. Call `validate` with `target: "all"`.
4. **Confirm the edges actually landed.** A clean validate is not sufficient: `BaseFrontmatterSchema` passes through unknown keys, so a document with the wrong field name parses clean, validates clean, and contributes zero graph edges. Call `query_graph` with `status` for freshness, then spot-check one migrated supersession chain with `ancestors` or `descendants`. Invisible edges are the exact failure this schema change existed to eliminate.
5. Remove the report byproducts from the target repo, or add them to its ignore rules: `migrate-link-schema-report.json`, `migrate-link-schema-report.md`, `depath-report.json`.

### Exit criteria

Graph rebuilt, `validate` clean, a migrated succession chain verified as a real edge, byproducts gone.

---

## Notes

- **Two passes, never interleaved.** Each migrator computes the full model and every splice read-only, then writes. A mid-run failure cannot leave a corpus half-transformed in file order.
- **No parse-and-reserialize.** Writes are line-range splices, so key order, array style, and in-block comments survive byte-for-byte. Do not "simplify" either script into a `yaml.dump()` round-trip — nine documents in the original corpora carried comments inside their `links:` block that a dump would eat.
- **`resolved_by` survives nowhere.** Paired entries are dropped as redundant, because the forward edge already lives on the target; unpaired entries refuse the document.
- **`refined_by` stays loser-side** and is deliberately not inverted to `refines`. No target document grows a new field.
- **Empty is omitted.** `succeeded_by`, `resolves` and `refined_by` are dropped when empty; `links:` is always emitted, as `links: []` when empty, on every migrated document.
- **The fixtures are the oracle.** `scripts/__fixtures__/migration/README.md` states, per fixture, the real document it came from, the hazard it encodes, and the exact expected post-migration frontmatter. `__fixtures__/migration-adversarial/` covers the text-surgery edge cases: CRLF, no trailing newline, already-flat input, a comment inside the block, `links:` as the last key. Read both before changing migrator behavior, and use them as a rehearsal corpus if you want to see a report before pointing at a real one.
