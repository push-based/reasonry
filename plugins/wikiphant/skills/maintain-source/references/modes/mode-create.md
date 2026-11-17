# Mode: create

Write one ADR, RFC, or EVID, after checking that a new document is the right answer.

## 1. Pick the type

| The material… | Type |
| --- | --- |
| Commits to an approach: agreed in a discussion, merged in a change, enforced in code, or adopted from outside | **ADR** |
| Holds a question open: options compete and nobody has chosen | **RFC** |
| Measures or audits something: data, benchmarks, test results, an analysis | **EVID** |
| Is trivial and easy to reverse | **No document.** Say so |

A new file in `plan/` or `context/` follows
[supporting-docs.md](../body-guides/supporting-docs.md) instead of this mode.

Material that both commits and measures is an ADR *and* an EVID that link to each other. A question
with a proposed answer is an ADR in `draft`, not an RFC. If the type is unclear, ask.

**This mode records material that is already settled.** Whether raw material holds a decision at all
is a harder question, and [intake](./mode-intake.md) answers it. If you are looking at an
unprocessed transcript, PR, or article, switch to intake.

### An ADR written from evidence

When two or more `live` EVIDs agree on one approach and no `live` ADR governs it, write an ADR in
`draft`:

- **Context** states what the evidence shows, with each EVID's ID and the section it comes from.
- **Decision** states the approach the evidence supports, as a proposal. Mark any part the evidence
  doesn't carry as 💡 **Invented.**
- `links` lists the EVIDs.

The person accepts or rejects it through the [challenge gate](../lifecycle/challenge-gate.md). An
ADR from evidence never starts as `accepted`.

## 2. Check, then scaffold

1. **Read the tag vocabulary.** `get_config` with the initiative returns its tags. If the initiative
   isn't named, ask: the initiatives are in `get_config`'s answer. If the person named no tags, pick
   them from the vocabulary by the material's topic, and ask if you're unsure.
2. **Check for an existing document.** Run `search` on the title and the concept, `list_documents`
   with the likely tags, and `read_document` on each close hit.

   | Situation | Do |
   | --- | --- |
   | A document already records the same decision, question, or evidence | Don't create. Update it, or switch to [transition](./mode-transition.md) |
   | The new decision replaces an accepted ADR | Create it and name the ADR it replaces in Context. Supersede the old one in [transition](./mode-transition.md) after the new one is accepted |
   | The new material is supporting data for an ADR or RFC | Create an EVID and add it to that document's `links` |
   | The material is distinct | Create |

   Tell the person the verdict and the documents you compared.
3. **Scaffold.** Call `scaffold_document` with the type, initiative, title, tags, and owners (team
   names), and `execute: false`. The type is a name `get_config` lists, such as `adr`, `rfc`,
   or `evidence`. The tool also takes `evid` for `evidence`, but `doc_type` and every other tool
   use `evidence`. Show the preview, then call again with `execute: true`. Keep what the tool writes:
   the next free ID, the frontmatter, and the type's required headings from the configuration.
   Write under those headings.

## 3. Write the body

Read the guide for the type: [adr.md](../body-guides/adr.md), [rfc.md](../body-guides/rfc.md), or
[evid.md](../body-guides/evid.md). Each follows [register.md](../body-guides/register.md) and the
workspace's "When you write" rules in `AGENTS.md`.

Before you finish an ADR or RFC, check whether it leans on evidence that belongs in an EVID:
benchmarks, scores, audit findings, test results, or data longer than a short paragraph. If it
does, write the EVID now and link it, or mark the ADR or RFC as lacking evidence.

Then write `summary`: 1–3 sentences on what was decided, proposed, or found.

## 4. Link and assign

- **Links.** Add related IDs to `links`. Add `refined_by` on an older document this one refines, and
  `resolves` on an ADR that answers an RFC. A `succeeded_by` on an older document this one replaces
  waits until this one binds: [transition](./mode-transition.md) writes it. Each structural field
  goes on one side only.
- **Reviewers.** Name the teams the decision binds, never a person.

## 5. Finish

Run `rebuild_graph`, then `validate`. `validate` also checks counts against lists and table totals
inside the document. Fix what it reports.

An ADR stays in `draft` until the challenge gate. Tell the person when it's ready for the gate.

## Returns

| Field | Value |
| --- | --- |
| Document | The new ID, its path, and its status |
| Check | The verdict and the documents compared |
| Companions | Any EVID written or linked for the evidence |
| Validation | The `validate` result |
