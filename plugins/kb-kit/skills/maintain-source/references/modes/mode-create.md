# Mode: Create

Create a new ADR, RFC, or Evidence record with correct frontmatter, tags, body structure, and cross-references — but only after confirming a new document is actually warranted.

## Step 1: Classify and Scope

Two entry paths. Both end with the document type fixed and the document count known.

### Path A — a decision set arrived

`research-topic` Phase 7 writes one to `source/raw/YYYY-MM-DD-<topic-slug>-decisions.md`. It has
already fixed the type and the count. Read it in full and write from it: its settled positions are the
decisions this document records, so do not re-derive them and do not re-open a settled axis here.

Carry two things forward unsoftened:

- Positions marked 💡 **invented** stay visibly the author's own construction in the body.
- Anything the set lists as deferred or retired belongs in Open Questions or Alternatives Considered,
  rather than dropped.

The decision set is an input, never a source to cite. It stays in `source/raw/` and is never linked
from frontmatter or body.

**The document count binds.** Where the set's §5 handoff names more than one document, write more than
one; create mode does not collapse a split on its own judgement. To write one anyway, record the
override in the changelog entry (Step 8) with its reason — what made the separate decisions one
decision after all. An override is a human act: state it, get approval, apply it visibly.

This fires on decision count, not on length. A document already known to hold more than one decision
is the failure that `maxLines` reports only once the writing is done and the cost is spent.

### Path B — no decision set

Pick the type from what the material settles:

| The material… | Type |
| ------------- | ---- |
| commits to an approach — agreed in a discussion, merged in a change, enforced in code, or adopted from outside | **ADR** |
| holds the question open — options compete and nobody has chosen | **RFC** |
| measures or audits something — data, benchmarks, PoC results, codebase analysis | **EVID** |
| is trivial and easily reversed | **No document** — say so |

Material that both commits and measures is an ADR *and* an EVID with cross-references, not a choice
between them. If it is ambiguous, ask.

**This path assumes the material is already settled** — someone handed you a decision to record. Whether
raw material *contains* a settled decision is a different question, and a harder one: the signals differ
by source kind, and a conversationally phrased commitment reads as discussion. That judgement belongs to
`intake`, which dispatches `raw-intake-triager` for it. If you are looking at an unprocessed transcript,
PR, or article, stop and route there.

## Step 2: Preflight, Then Scaffold

Three parts, in order: read the vocabulary, check nothing already covers this, then scaffold.

### 2a. Read the tag vocabulary first

Both halves of this step depend on it: the preflight filters by tag, and the scaffold rejects a tag
from outside the vocabulary. Read the target initiative's `initiative.json` → `tags` before either.
Facet families are per-initiative (`topic/*` + `kind/*`, for instance) — read them rather than recall
them.

Where the initiative is unstated, ask rather than assume; the initiatives are the directories under
`source/initiatives/`. An initiative still on the legacy flat vocabulary declares no `tags` — there,
pass `domain`/`layers` instead.

### 2b. Duplicate / overlap preflight

Before scaffolding, check whether this should be a new document at all.

Run the duplicate-control sequence in SKILL.md § Shared Rules, with two calls this mode adds:
`find_references` on a related ID to see what points at a candidate, and `read_document` on any
promising match to read it in full.

Assess the request against these outcomes:

| Situation                                            | Preferred Action                                              |
| ---------------------------------------------------- | ------------------------------------------------------------- |
| Existing ADR already records the same decision       | **Do not create** — update / refine / transition existing ADR |
| Existing RFC already frames the open question        | **Do not create** — update or resolve existing RFC            |
| Existing EVID already validates the same claim       | **Do not create** — extend/update existing EVID               |
| New request replaces an accepted ADR                 | **Create** new ADR, then plan supersession/transition         |
| New request adds large supporting data to an ADR/RFC | **Create** EVID and add its ID to the ADR/RFC's `links`        |
| New request is genuinely distinct                    | Proceed with scaffold                                         |

Present a brief verdict in the create plan:

```markdown
### Duplicate Preflight

- Existing related docs: ...
- Verdict: create / update-existing / supersede-existing / attach-evidence
- Why: ...
```

If the verdict is not **create**, stop and recommend the more appropriate mode.

### 2c. Scaffold

Call `scaffold_document` with `type: "<adr|rfc|evid>", initiative: "<slug>", title: "<title>", tags: [...], owners: ["<team/org>"], execute: false` (dry-run). Review the preview. On approval, re-call with `execute: true`.

Keep everything the scaffold writes. The frontmatter carries the correct next ID, and the body carries the type's required headings projected from `templates.<type>` in `docs-mcp.config.json` — write under them rather than replacing them. Adding an optional section is the author's call; a heading outside `required ∪ optional` warns on `validate`.

**Body guide per type.** Step 4 writes against these.

| Type | Body guide (Step 4) |
| ---- | ------------------- |
| **ADR** | [adr-mode.md](../body-guides/adr-mode.md) |
| **RFC** | [rfc-mode.md](../body-guides/rfc-mode.md) |
| **EVID** | [evid-mode.md](../body-guides/evid-mode.md) — the scaffold writes two headings; add the block for the evidence kind |

## Step 3: Tag

Apply tags from the vocabulary read at Step 2a. Where the user did not specify them, infer from context. If uncertain, ask.

## Step 4: Write the Body

Two parts: settle where the evidence belongs, then write against the type's guide.

### 4a. Evidence gate

Before finalizing an ADR or RFC, explicitly check whether the body depends on evidence that should live in an EVID.

Create or require an EVID when any of the following are true:

- the Context / Problem section cites benchmarks, scoring, audit findings, or PoC validation,
- the supporting data would take more than a short paragraph to explain,
- a reviewer is likely to ask "how was this validated?",
- reproducibility matters.

If evidence is required but not yet documented, either create a companion EVID now or clearly mark the ADR/RFC as lacking evidence support.

### 4b. Write it

Load the body guide for the type — the third column of Step 2c's per-type table.

After writing the body, write the `summary` frontmatter field: 1–3 sentences capturing the core decision, proposal, or finding. Recommended where the initiative's manifest lists `summary` in `recommends`.

## Step 5: Cross-Reference

Add links to related documents using shared rules (see SKILL.md).

`links` is see-also and may be recorded on both documents. The structural fields — `resolves`,
`succeeded_by`, `refined_by` — are authored on one document only, the one that asserts the relation;
the target carries no reverse field.

## Step 6: Assign Reviewers

Assign reviewers by the scope the decision binds — the teams that carry it. Use team or organisation names; an individual person name in an ownership field is what this rule exists to keep out, since the field outlives the person's involvement. If the document is created as draft, note who should review it once promoted.

## Step 7: Self-Consistency Read

`validate` reaches the arithmetic half of self-comparison — a `Total` that does not sum, a count the
list below it contradicts. Nothing reaches the rest: a document can redefine a set it fixed three
sections earlier, or claim a property its own detail contradicts, and pass every check clean. This
step covers that. Run `validate` first; it takes the countable defects off this read's plate.

### 7a: Dispatch

Run this **here**, after the body, cross-references and reviewers are in place — the document must be
read in the shape it will ship, not the shape it had at Step 4.

Dispatch the `document-self-consistency-reader` sub-agent with:

> "target: '<path to the file just written>'; doc_kind: source. Read it whole and report
> intra-document defects across the six core classes. named_checks: [<see below>].
> Distinguish defects from deliberately held tensions. Do not fix anything."

**Fill `named_checks` yourself** — you know where the risk is and the reader does not. Name every
stated total or count, every pair of sections whose claims cross, and on an amendment the sibling the
edit must agree with. Naming narrows attention, never scope: all six classes run regardless, so a
wrong guess cannot suppress the finding you failed to anticipate.

**On an amendment**, add `changed_sections: [<headings the edit touched>]`.

### 7b: Collect the whole envelope before changing anything

**Do not fix findings as you read them.** Read the entire envelope and write the fix list down. Fixing
one at a time is what turns one read into a loop.

| Finding | Disposition |
| --- | --- |
| `defect`, `changes_behaviour: true` | Fix — the document is undecided on the page |
| `defect`, `changes_behaviour: false` | Fix, or record why it stands |
| `held_tension` | Confirm the document labels it as held. If it does not, the label is the fix |
| `unclear` | Resolve it yourself; it is one read away |

Read `named_check_results` too: `clean` is an answer you asked for, `could_not_run` means you named
something the reader could not evaluate.

The reader detects only. Every fix is your edit, under the usual approval gate — and an empty envelope
means it found nothing, **not** that the document is correct.

### 7c: Fix once, in one batch

Apply the fix list as a **single editing pass**, tracing what depends on each section before you change
it. A repair made without that satisfies its own justification and breaks an invariant three sections
away, with no second read behind it to catch that.

On the create path `propagation_targets` is **not emitted** — the reader returns it only where
`changed_sections` was supplied, which Step 7a does not. Trace the dependents by hand instead: search
the document for what cites the number, restates the rule, or relies on the definition. On an
amendment, read the field. Its absence on the create path means nothing requested it, not that nothing
depends on the text, and reading that silence as an all-clear is the failure this step prevents.

### 7d: Stop. There is no second read.

**One dispatch per document. Do not re-dispatch after fixing.** Finalize and move to Step 8.

This is measured, not cautious: read-fix-reread does not converge. The reader's own
§ *Why there is no second read* carries the measurement and the reason.

**If you genuinely need a verification read** — you rewrote a section wholesale, or the user asked —
dispatch it by hand with `fix_round: true` and treat the result as advisory. It sits outside this
mode's flow and licenses no third. Findings it marks `fix_induced: true` belong in the changelog entry.

## Step 8: Finalize

Apply shared maintenance rules (changelog, validate frontmatter).

## Quality Checklist

- [ ] Duplicate / overlap preflight completed
- [ ] All required frontmatter fields present and valid (`doc_type: evidence` not `evid`)
- [ ] `summary` written (where the initiative's `recommends` lists it)
- [ ] Tags set from the initiative's declared vocabulary (its `initiative.json`)
- [ ] Evidence gate passed (or companion EVID created / linked)
- [ ] Body follows the mode-specific template
- [ ] Cross-references recorded: `links` for see-also and evidence; `resolves` / `succeeded_by` / `refined_by` for the structural ones, on one side only
- [ ] Reviewers assigned (except for drafts)
- [ ] Decision set (if any) consumed — no settled axis re-derived, invented positions still marked
- [ ] Decision set's document count honoured, or the override recorded in the changelog with its reason
- [ ] Self-consistency read dispatched **once** after cross-references, with `named_checks` filled from the document's own counts and crossing sections
- [ ] Whole envelope collected before any edit; fixes applied as one batch, with dependents traced by hand on the create path or read from `propagation_targets` on an amendment
- [ ] No re-dispatch after fixing — residual findings recorded, not chased
- [ ] Changelog updated
- [ ] `validate` run with `target: "source"` — zero errors before closing

## Returns

| Field | Value |
| --- | --- |
| Document | the new ID and the path it was written to |
| Type and status | `adr` / `rfc` / `evidence`, and the status it was created at |
| Preflight verdict | create / update-existing / supersede-existing / attach-evidence, with the documents compared |
| Self-consistency | findings by classification, what was fixed, and what was recorded as standing |
| Companion documents | any EVID created or linked under the evidence gate |
| Validation | `validate` result for `source` and `xrefs` |
| Overrides | a decision-set document-count override, with the reason recorded in the changelog |

`mode-intake.md` and `mode-review-reports.md` are the two callers that consume this.
