# Mode: Review Reports

Triage and resolve agent-created reports in `source/reports/`. Reports are feedback from agents in consuming product repos — they describe drift, contradictions, or missing evidence. This mode reviews and resolves them; creating one is the external tool surface's job via `report_issue`. SKILL.md § Reports names the route for a report raised from inside this skill.

## Step 1: List Open Reports

Call `list_documents` with `doc_type: "report"` to see all reports. Filter by status as needed:

| Goal                    | Filter                                          |
| ----------------------- | ----------------------------------------------- |
| See all unresolved      | `status: "open"`                                |
| See untriaged only      | `status: "open"`, then filter to those with no `severity` |
| See the triaged backlog | `status: "open"`, then filter to those carrying a `severity` |
| See resolved history    | `status: "resolved"`                            |
| Focus on one initiative | Add `initiative: "<slug>"`                      |

If the user asks about a specific report (e.g. "resolve RPT-0001"), skip listing and go directly to Step 3.

## Step 2: Triage (no status change)

A report stays `open` until it is closed. Triage records what was found — it does not move the report.
A `severity` on an open report is the mark that a human has read it.

For each report with no `severity`:

1. **Read the report** — call `read_document` with `id: "RPT-NNNN"`.
2. **Validate related sources** — call `read_document` for each `related_sources` entry. Confirm they exist and are still active (not superseded/archived). If a related source has been superseded, note this — the report may already be stale.
3. **Assess severity** — based on the observation:
   - `high` — active rule is violated in production code, or two accepted ADRs contradict each other
   - `medium` — drift exists but has a workaround, or evidence is weak but not blocking
   - `low` — cosmetic drift, or the missing evidence is for a low-impact decision
4. **Write it** — edit the report frontmatter to add `severity: <low|medium|high>`. Leave `status: open`.

Triage and closure often happen in one sitting; where they do, carry the severity straight into Step 3
rather than writing it and stopping.

Present a triage summary before applying:

```markdown
### Triage: RPT-NNNN

- **Type:** drift / contradiction / missing-evidence
- **Related sources:** ADR-PROJ-0043, EVID-PROJ-0010
- **Source status:** all active / some superseded
- **Severity:** medium
- **Assessment:** <one-line summary of what's wrong and how urgent it is>
- **Recommended action:** resolve / reject / defer
```

**STOP and wait for approval** before transitioning.

## Step 3: Resolve (open → resolved)

For each report to resolve:

1. **Determine the fix** — what source/wiki changes address the reported issue?

   | Report type         | Typical resolution                                                                |
   | ------------------- | --------------------------------------------------------------------------------- |
   | `drift`             | Update the ADR/wiki to match reality, or fix the code (out of scope — note it)   |
   | `contradiction`     | Supersede one ADR, or create a new ADR that reconciles both                       |
   | `missing-evidence`  | Create an EVID documenting the missing data, link it to the ADR                  |

2. **Execute the fix** — use other maintain-source modes as sub-operations:
   - [create mode](./mode-create.md) for new ADRs/EVIDs
   - [transition mode](./mode-transition.md) for status changes (supersede, archive)
   - [consolidate mode](./mode-consolidate.md) where a contradiction report names a whole group rather than a pair
   - Direct file edits for wiki updates (or delegate to maintain-wiki)

3. **Build the resolution block** — the field set is in
   [status-transitions.md](../lifecycle/status-transitions.md) § Report Transitions.

4. **Update the report:**
   - Call `transition_status` with `id: "RPT-NNNN", to_status: "resolved", execute: false` (dry-run).
   - Edit the report frontmatter to add the `resolution` block.
   - Fill in the `## Resolution` body section with a narrative of what was done.

5. **Validate** — call `validate` with `target: "source"`, then `rebuild_graph`.

Present a resolution plan before applying:

```markdown
### Resolution Plan: RPT-NNNN

| Action                          | Detail                                    |
| ------------------------------- | ----------------------------------------- |
| Create EVID                     | EVID-PROJ-0012 — audit results            |
| Update ADR-PROJ-0043            | Add evidence link                         |
| Transition RPT-NNNN → resolved  | resolution.action: evidence-added         |
```

## Step 4: Reject (open → rejected)

For reports that are not actionable:

1. **Build the rejection block** — the field set is in
   [status-transitions.md](../lifecycle/status-transitions.md) § Report Transitions.

2. **Update the report:**
   - Call `transition_status` with `id: "RPT-NNNN", to_status: "rejected", execute: false`.
   - Edit the report frontmatter to add the `rejection` block.

Common rejection reasons:
- Related source has been superseded since the report was created
- The observed drift is intentional and documented elsewhere
- The agent misinterpreted the canonical rule
- Duplicate of an already-resolved report

## Step 5: Batch Review

When reviewing multiple reports at once, present a summary table:

```markdown
### Report Review Summary

| Report    | Type         | Severity | Related Sources     | Recommendation |
| --------- | ------------ | -------- | ------------------- | -------------- |
| RPT-0001  | drift        | high     | ADR-PROJ-0043       | resolve        |
| RPT-0002  | contradiction| medium   | ADR-OPS-0010, ADR-OPS-0015 | resolve  |
| RPT-0003  | drift        | —        | ADR-PROJ-0027       | reject (stale) |
```

Process in severity order: high → medium → low.

## Quality Checklist

- [ ] All `related_sources` validated (exist and are active)
- [ ] Severity assigned before the report is closed
- [ ] Resolution/rejection block complete with all required fields
- [ ] `## Resolution` body section filled in (for resolved reports)
- [ ] Resulting documents created and cross-referenced (if applicable)
- [ ] `validate` run with `target: "source"` — zero errors
- [ ] `rebuild_graph` called after mutations
