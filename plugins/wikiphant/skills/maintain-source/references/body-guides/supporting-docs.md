# Supporting documents

The body guide for the files in an initiative's `plan/` and `context/` folders. Each is a document
of the type its folder names: `get_config` lists the types, their ID forms, and their folders.
Unlike a decision, open question, or evidence document, these files accumulate rather than being
written once, so the guide is a matrix of what goes where plus the rules for adding to a file
someone else shaped.

`intake` step 5 is the usual caller. The rules hold for any mode that touches these files.

To start one, call `scaffold_document` with the folder's type, the initiative, and a title, with
`execute: false` first. A type with named IDs also takes `name`: in the preset, `type: plan` with
`name: roadmap` gives `PLAN-ROADMAP` in `plan/roadmap.md`, with the type's first status. A type with
a fixed ID, such as the charter, has one document per initiative, and the tool refuses a second.
Run `validate` after the write.

## Update Matrix

| File | What to add/update | When |
|------|-------------------|------|
| `plan/roadmap.md` | Phases, milestones, timeline rows | New phase identified, dates shift |
| `plan/workstreams.md` | Work tracks with purpose, owner, status | New parallel track, status changes |
| `plan/dependencies.md` | Blockers with owner, fallback | New dependency or resolution |
| `plan/rollout-plan.md` | Adoption sequence, rollout gates | Shipping scope known |
| `context/charter.md` | Scope, goals, constraints sections | Mandate shifts, new constraints |
| `context/stakeholders.md` | Role, team, responsibilities | New roles or teams, role changes |
| `context/glossary.md` | Term + definition (alphabetical) | New term in any decision/open question |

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

The workspace's "When you write" rules bite hardest here: `context/stakeholders.md` is the file most likely to attract a name. Record roles and teams, never people.

## Corpus-state claims — do not write them

Orientation text — the charter's status line, an initiative's `AGENTS.md`, the workspace's root
README — describes what a corpus is *for*. It must not state how much the corpus currently *holds*.

**Never write into orientation text:**

- Document counts — "27 evidence documents", "16 accepted decisions + 10 evidence documents"
- Current-total ID ranges — "EVID-PROJ-0001…0027"
- Emptiness claims that expire — "no decisions recorded yet", "nothing here yet"
- Derived-layer counts — "an 8-page wiki synthesis layer", "a 30-term glossary"

Each is a cache with no invalidation: correct the day it is written, wrong at the next intake.
`validate` reads frontmatter and structure, not narrative, so these claims rot while it reports
clean.

**Write instead:** qualitative state (`populated`, `scaffold only`,
`evidence documents only — by charter design`) and point the reader at `list_documents` for live
figures.

**The test:** _does adding one document make this sentence false?_ If yes, it does not belong in
orientation text.

**Safe to record** — immutable history, which describes what happened rather than what currently
exists:

- Batch→ID provenance: "Conference batch — EVID-PROJ-0001…0012"
- Bootstrap dates: "bootstrapped 2026-01-15"
- Design statements: "no decisions or open questions — by charter design"
