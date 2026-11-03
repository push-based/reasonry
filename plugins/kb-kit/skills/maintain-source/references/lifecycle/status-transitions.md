# Status Transitions Reference

## ADR Lifecycle

```
                              ┌──────────┐
                              │  draft   │
                              └────┬─────┘
                                   │
                            ┌──────▼─────┐
                            │  proposed  │
                            └──┬──────┬──┘
                               │      │
                        ┌──────▼───┐ ┌▼─────────┐
                        │ accepted │ │ rejected │
                        └─┬──┬──┬──┘ └──────────┘
                          │  │  │
                 ┌────────┘  │  └────────┐
                 ▼           ▼           ▼
           ┌──────────┐ ┌─────────┐ ┌──────────┐
           │superseded│ │ blocked │ │ archived │
           └──────────┘ └─────────┘ └──────────┘
```

## Legal ADR Transitions

| From | To | Trigger | Who | Frontmatter Changes | Move to | Extra |
|------|-----|---------|-----|-------------------|---------|-------|
| `draft` | `proposed` | Ready for feedback | Author | Populate `reviewers` | `decisions/proposed/` | — |
| `proposed` | `accepted` | Consensus | Reviewers | `status: accepted`, `date: <today>` | `decisions/accepted/` | Challenge gate — mandatory, see [challenge-gate.md](./challenge-gate.md). Record its verdict in the changelog entry |
| `proposed` | `rejected` | Declined | Reviewers | `status: rejected` | `decisions/rejected/` | Document reason in Context |
| `accepted` | `superseded` | New ADR replaces | New ADR author | `status: superseded`, `succeeded_by`, `date: <today>` | `decisions/superseded/` | Deprecation notice stating the scope. Nothing is written on the new ADR |
| `accepted` | `archived` | No longer relevant | Initiative owner | `status: archived`, `date: <today>` | `decisions/archived/` | Never delete |
| `accepted` | `blocked` | External dependency | Author/owner | `status: blocked`, `date: <today>` | `decisions/blocked/` | Document blocker in body |
| `blocked` | `accepted` | Blocker resolved | Author/owner | `status: accepted`, `date: <today>` | `decisions/accepted/` | Remove blocker note |

## Retiring a Document

The canonical mechanics. Every mode that retires a document — `transition`, `consolidate`,
`review-reports` — works from this section rather than restating it.

**Everything is authored on the retiring document. Nothing is written on the successor.** The graph
synthesizes the inbound direction; a reverse field would be a second declaration of one relation.

| Pattern | Status | Field on the retiring doc | Move to | The banner must say |
|---------|--------|---------------------------|---------|---------------------|
| **Supersede** | `superseded` | `succeeded_by: ["<ID>"]` | `decisions/superseded/` | what the successor took over, and whether it reversed the decision or absorbed it |
| **Absorb** (a merge moved the content) | `superseded` | `succeeded_by: ["<target>"]` | `decisions/superseded/` | *absorbed*, not merely replaced — the content now lives in the target |
| **Archive** | `archived` | — | `decisions/archived/` | why it stopped being relevant |
| **RFC resolution** | `resolved` | `succeeded_by: ["<ADR>"]` | — (RFCs stay flat) | which ADR settled it. The ADR carries `resolves` |

**Never delete a retired document.** Use `remove` mode only for what should never have existed.

### The banner carries the scope; frontmatter cannot

`succeeded_by` records *that* a successor exists, never *how much* it took. That is the whole reason
the banner is mandatory. `transition_status` inserts a bare `> ⚠️ **Superseded by <ID>**` line —
replace it with the sentence a future reader has to act on.

```markdown
> ⚠️ **Superseded by [<ID>](path)** on YYYY-MM-DD. <what the successor took over>
> ⚠️ **Absorbed into [<ID>](path)** on YYYY-MM-DD. Original kept for ID traceability.
> 📦 **Archived** on YYYY-MM-DD. <reason>
```

After any retirement, clean the references pointing at it — see
[reference-hygiene.md](./reference-hygiene.md). The succession chain itself is exempt: `succeeded_by`,
`resolves` and `refined_by` are meant to point at retired documents.

### Not a retirement

Both keep the document live, both are top-level fields on the **older** document, and neither has a
reverse field.

| Pattern | Field | Status change? | File move? |
|---------|-------|---------------|-----------|
| Partial supersession | `succeeded_by: ["ADR-{PREFIX}-NNNN"]` | No — stays `accepted`, and that is what makes it *partial* | No |
| Refinement | `refined_by: ["ADR-{PREFIX}-NNNN"]` | No — both stay `accepted` | No |

`succeeded_by` present alongside a live status is how a reader recognises a partial supersession: both
documents are authoritative, and the banner is the only thing that says where the line falls. State
which part the successor now owns and which part this document still governs.

## RFC Transitions

| From | To | Trigger | Required Actions |
|------|-----|---------|-----------------|
| `draft` | `open` | Ready for discussion | Share with reviewers |
| `open` | `resolved` | ADR accepted that answers it | Set `succeeded_by` on the RFC, `resolves` on the ADR, deprecation notice |
| `open` | `rejected` | Declined without ADR | Document reason |

## Evidence Transitions

| From | To | Trigger |
|------|-----|---------|
| `draft` | `documented` | Analysis complete and reviewed |

## Directory Structure

| ADR Status | Directory |
|------------|-----------|
| draft | `decisions/draft/` |
| proposed | `decisions/proposed/` |
| accepted | `decisions/accepted/` |
| rejected | `decisions/rejected/` |
| superseded | `decisions/superseded/` |
| blocked | `decisions/blocked/` |
| archived | `decisions/archived/` |

RFCs and EVIDs stay flat — no status subfolders.

## Report Transitions

Reports live in `source/reports/` (flat, no status subfolders). `report_issue` creates one; a human or the `maintain-source` skill closes it.

```
  ┌──────────┐
  │   open   │ ← created by an agent
  └──┬────┬──┘
     │    │
     ▼    ▼
┌─────────┐ ┌──────────┐
│ resolved│ │ rejected │
└─────────┘ └──────────┘
```

| From | To | Trigger | Who | Frontmatter Changes | File Move | Extra |
|------|-----|---------|-----|-------------------|-----------|-------|
| `open` | `resolved` | Issue addressed | Resolver | `status: resolved`, add `resolution` block | No | Fill `## Resolution` body section |
| `open` | `rejected` | Report not actionable | Reviewer | `status: rejected`, add `rejection` block | No | — |

`severity` is set during triage and needs no status of its own — an `open` report may carry it. A
triaged report that is real but not yet fixed stays `open` with a severity on it, and lint surfaces the
backlog by severity rather than by status.

### Resolution Block (required when resolved)

```yaml
resolution:
  resolved_by: "<team name>"
  resolved_date: YYYY-MM-DD
  action: source-updated | wiki-refreshed | evidence-added | no-action-needed
  resulting_docs: ["EVID-PROJ-0012"]  # optional
  note: "Brief explanation"          # optional
```

### Rejection Block (required when rejected)

```yaml
rejection:
  rejected_by: "<team name>"
  rejected_date: YYYY-MM-DD
  reason: "Why the report is not actionable"
```
