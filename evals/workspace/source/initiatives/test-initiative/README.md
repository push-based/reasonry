# Veltmark Tramways

Decisions, open questions, and evidence for the tram network of Veltmark, a fictional city, kept as
a fixture for kb-kit evaluations.

- **Slug:** `test-initiative`
- **ID prefix:** `ADR-VT` (→ `ADR-VT-NNNN`, `RFC-VT-NNNN`, `EVID-VT-NNNN`)
- **Status:** fictional eval corpus — bootstrapped and seeded 2026-11-03.
- **Live counts:** run `list_documents` with `initiative: test-initiative`.
- **Charter:** [context/charter.md](context/charter.md)

## Layout

| Dir          | Holds                           |
| ------------ | ------------------------------- |
| `context/`   | charter, glossary, stakeholders |
| `decisions/` | ADRs (by status subfolder)      |
| `proposals/` | RFCs (flat)                     |
| `evidence/`  | EVIDs (flat)                    |
| `plan/`      | roadmap, dependencies           |

## Next step

Record new decisions with `maintain-source` create, or scope one first with `research-topic`.
