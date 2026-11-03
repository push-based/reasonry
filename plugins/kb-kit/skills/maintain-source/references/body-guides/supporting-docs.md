# Supporting Docs

The body guide for the fourth document class this skill writes — `plan/`, `context/`, and the
orientation READMEs. Unlike an ADR, RFC or EVID, these accumulate rather than being authored once, so
the guide is a matrix of what goes where plus the rules for adding to a file someone else shaped.

`intake` Step 5 is the usual caller. The rules hold for any mode that touches these files.

## Update Matrix

| File | What to add/update | When |
|------|-------------------|------|
| `plan/roadmap.md` | Phases, milestones, timeline rows | New phase identified, dates shift |
| `plan/workstreams.md` | Work tracks with purpose, owner, status | New parallel track, status changes |
| `plan/dependencies.md` | Blockers with owner, fallback | New dependency or resolution |
| `plan/rollout-plan.md` | Adoption sequence, rollout gates | Shipping scope known |
| `context/charter.md` | Scope, goals, constraints sections | Mandate shifts, new constraints |
| `context/stakeholders.md` | Name, role, responsibilities | New people, role changes |
| `context/glossary.md` | Term + definition (alphabetical) | New term in any ADR/RFC |
| `README.md` (initiative) | Purpose, layout, filing rules, next step | Rarely — when the initiative's *purpose or structure* changes. **Never** to update document counts (see below) |

## Rules

1. **Read before writing** — understand current structure
2. **Append, don't replace** — charter accumulates, never resets
3. **Cite the source** — e.g., "Added from [rollout-roadmap.md]"
4. **Keep existing structure** — match the file's headings, table formats and conventions where that
   file already matches the shape the § Update Matrix names for it. Where it does not, or where you
   cannot tell, write the Update Matrix shape rather than propagating what is there.
5. **Flag conflicts** — if source contradicts existing content, flag for user rather than overwriting

## Register

Follows [register.md](./register.md). One carve-out: rule 8's grounding markers (`_Source:`, 💡
**Invented.**) are for a document that takes a position. A roadmap row or a glossary entry takes none,
and Rule 3 above already covers where the content came from.

Rule 9 bites hardest here — `context/stakeholders.md` is the file most likely to attract a name.

## Corpus-state claims — do not write them

Orientation files — an initiative's `README.md`, the charter status blurb, the workspace-root
README — describe what a corpus is *for*. They must not state how much it currently *holds*.

**Never write into an orientation file:**

- Document counts — "27 EVIDs", "16 accepted ADRs + 10 EVIDs"
- Current-total ID ranges — "EVID-PROJ-0001…0027"
- Emptiness claims that expire — "no decisions recorded yet", "nothing here yet"
- Derived-layer counts — "an 8-page wiki synthesis layer", "a 30-term glossary"

Each is a cache with no invalidation: correct the day it is written, wrong at the next intake.
Nothing validates them — untyped READMEs are invisible to every engine surface, and the
validation cores read frontmatter, not narrative — so they rot silently while
`validate --target all --strict` reports clean.

**Write instead:** qualitative state (`populated`, `scaffold only`, `EVIDs only — by charter
design`) and point the reader at `list_documents` for live figures.

**The test:** _does adding one document make this sentence false?_ If yes, it does not belong in
an orientation file.

**Safe to record** — immutable history, which describes what happened rather than what currently
exists:

- Batch→ID provenance: "Conference batch — EVID-PROJ-0001…0012"
- Bootstrap dates: "bootstrapped 2026-01-15"
- Design statements: "no ADRs or RFCs — by charter design"
