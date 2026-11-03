# Surface: `source/`

ADRs, RFCs, EVIDs, reports, and the supporting `plan/` and `context/` files. Assumes SKILL.md Step 1
has run — the graph is fresh and `validate target: xrefs` has reported.

## 1. Frontmatter

Call `validate` with `target: "source", strict: true`.

Reports: missing fields, invalid status, malformed tags, bad IDs, malformed link fields (a nested
`links:` map is an error — it must be a flat list of IDs). **Errors are blockers.**

## 2. Cross-references

Read the Step 1 `xrefs` result and take the `source/` half.

Broken IDs and broken paths are **blockers**. Stale references — a live document whose flat `links`
points at a superseded or archived document — are **should fix**, and the fix is normally to repoint
at the successor. `succeeded_by`, `resolves` and `refined_by` are exempt: pointing at a retired
document is their job.

## 3. Untagged documents

Call `audit_values` with `fields: ["tags"]`. Empty tag arrays are untagged.

## 4. Orphans

Call `find_references` with `orphans: true`, scoped to `source/`. Charters and context documents are
legitimately standalone; do not report those.

## 5. Field consistency

Call `audit_values` with `fields: ["status", "tags", "owners", "reviewers"]`.

Reports misspellings, non-standard values, and inconsistent names. **Nice to have** unless a value is
outside the declared vocabulary, which is a frontmatter error.

## 6. Content quality

Read ADR/RFC/EVID bodies against their guides in `maintain-source/references/body-guides/`.

| Doc Type | Check | Flag when |
| -------- | ----- | --------- |
| ADR | Weak context | Context is vague, unquantified, or not evidence-backed where evidence is claimed |
| ADR | Missing tradeoffs | Consequences are one-sided, or alternatives are absent or thin |
| ADR/RFC | Missing evidence gate | Relies on PoC / benchmark / audit / scoring claims with no linked EVID |
| RFC | Weak proposal set | Fewer than 2 real options, or no meaningful tradeoff comparison |
| RFC | Dead open questions | Stale, answered elsewhere, or empty boilerplate |
| EVID | Weak reproducibility | "How to Reproduce" is too thin to verify independently |
| EVID | Weak result shape | Findings are narrative-only where structured data should exist |

## 7. Review freshness

| Doc Type / Status | Flag when |
| ----------------- | --------- |
| ADR `draft` / `proposed` | Unresolved for a long period with no visible movement |
| RFC `draft` / `open` | Open for a long period with no recent updates or resolution path |
| EVID `draft` | Still draft long after accepted ADRs/RFCs began citing it |

Each is a decision to put to a human, not a fix to apply — see [routing.md](./routing.md) § Decision
cards.

## 8. Redundancy signals

Where Step 1's `clusters` or `contradictions` output, or repeated titles, suggest overlapping
decisions, name the candidate group explicitly rather than leaving it as an observation.

Additionally call `search` with each flagged document's title or core concept — semantic duplicates
that structural queries miss are the ones consolidation exists for.

## 9. Open reports

Call `list_documents` with `doc_type: "report", status: "open"`.

| Flag | Meaning |
| --- | --- |
| Open with no `severity` | Never triaged |
| Open with `severity: high` | Triaged, real, unresolved |
| Open and old | Triaged and forgotten |

`severity` is set during triage and carries no status of its own, so age plus severity is the whole
signal here.
