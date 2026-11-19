# Mode: export

Ship a topic's knowledge as one Open Knowledge Format (OKF) v0.3 bundle for a named consumer that
can't reach the Wikiphant Keeper server. Run it only on an explicit request, such as "export the knowledge
on <topic> for <consumer>". Working on a topic the corpus covers is not a request to export it.

The wiki pages are already OKF concepts, so a bundle is a selection of them, cut and rewritten for
the consumer: current state only, readable without the corpus. The bundle is derived and
regenerable. When the corpus moves, rebuild it; never patch it by hand.

The contract follows the OKF v0.3 specification, `SPEC.md` in the
`open-knowledge-format/open-knowledge-format` repository on GitHub, checked 2026-11-19. Section
numbers below are the spec's.

**Inputs:** the consumer, the topic, and one or more initiatives. The bundle goes to
`output/okf/<consumer-or-topic>-<yyyy-mm>/`.

## 1. Select

1. Find the topic: `list_documents` for the wiki pages of the initiatives, `search` on the topic,
   and `query_graph` around the strongest hits.
2. **Resolve to the current state.** Follow `succeeded_by` to the live end of every thread.
   Documents in a status that isn't `live` never contribute. Material in a first status, such as an
   open question or a draft decision, stays out by default: list it separately so the person can opt
   a concept in as `status: draft`.
3. Cut the material into concepts, one per rule, architecture, standard, or procedure the consumer
   needs. Start from the existing pages and re-cut where the consumer needs a different cut. List
   each concept with its type, the pages and documents that feed it, and its scope in one line. List
   the exclusions with reasons.
4. Ask the person to approve the list as one batch
   ([conversation.md](../../maintain-source/references/conversation.md)). It binds: nothing outside it
   is written.

## 2. Write

Read every feeding page and document in full, then write one file per concept.

**Identity (§2).** A concept's ID is its path in the bundle without `.md`. Never write an `id` key on
a concept. A multi-initiative bundle uses one folder per initiative. `index.md` and `log.md` are
reserved and never hold a concept (§3.1).

**Frontmatter (§4.1, §5):**

| Key | Rule |
| --- | --- |
| `type` | Required, non-empty. Use the page's type, or a descriptive kind such as `Policy`, `Standard`, `Architecture`, `Guide`, `Reference` |
| `title` | The concept's name, without engine IDs |
| `description` | 1–2 sentences, written for this concept |
| `tags` | The feeding documents' tags, as they are |
| `status` | Leave it out for settled knowledge: the spec's default is `stable`. Write `draft` for a concept the person opted in |
| `generated` | `{ by: "process:maintain-knowledge/export", at: "<now, ISO 8601 with offset>" }`, with `at` in quotation marks (§4) |
| `sources` | Entries need `resource`. Keep external sources the documents cite, such as a pinned repository or spec, with `title`. Internal documents become entries only if the person opts in to internal IDs, as `{ id, resource }`. A `resource` that names a file in the bundle starts with `/`: any other path resolves from the concept's own folder (§6.2) |

**Body:**

1. State what holds now and how to apply it, in the consumer's terms. Carry concrete values, names,
   and code identifiers over exactly. Not the form of a decision document: no Context, Decision, or Consequences
   headings, no banners, no challenge records.
2. Link other concepts with links from the bundle root, such as `[Title](/path.md)` (§6): the
   link stays valid when the linking concept moves. Every link resolves inside the bundle. No `[[wikilinks]]`, and no path that leaves the
   bundle.
3. End with a `Sources:` line naming the governing documents by title, or by ID if the person opted
   in. Name material the bundle cites but doesn't synthesize as outside material, without a link.

**Reserved files:**

- **`index.md` (§8)** at the bundle root: frontmatter with `okf_version: "0.3"`, a `title`, and a
  `description` of one sentence on the bundle's scope and when to use it, because an agent with
  several bundles selects one by that sentence (§8.1). Add `license` only if the person names one.
  The body lists the concepts under headings, as bulleted links with each concept's description,
  then the note below. An `index.md` in a subfolder has no frontmatter.
- **`log.md` (§9):** no frontmatter, and date-grouped entries, newest first, under `YYYY-MM-DD` headings. The build entry
  names the consumer, the approved concept list, each concept's source IDs, the exclusions with
  reasons, the OKF version and the date this contract was checked against the spec, and the
  validation result.

The note in `index.md`, with its slots filled:

> **About this bundle.** This is a synthesized, current-state snapshot of a governed knowledge
> corpus, generated on {date} for {consumer}. Each concept states what holds today; superseded and
> unsettled decisions are left out on purpose, and `log.md` traces each concept to its sources. The
> bundle is derived and regenerable: the source corpus, not this bundle, is the record.

## 3. Validate

| Check | Pass when |
| --- | --- |
| Conformance (§3.2, §11) | Every non-reserved `.md` file has parseable frontmatter with a non-empty `type`, because a consumer skips a file without one, and the reserved files follow §8 and §9 |
| Links | Every link resolves inside the bundle; none leaves it; no `[[…]]` |
| Identity | No concept has an `id`, `owners`, `reviewers`, or `links` key |
| Genre | No headings of a decision document, banners, or challenge text; no engine IDs in bodies unless opted in |
| Current state | No concept states a retired rule as live; every exclusion is in `log.md` with its reason |

Write the result into the `log.md` entry. Hand over only when every check passes. If a check
fails, fix the step the failure belongs to and rebuild.

## 4. Hand over

Show the person the bundle tree and the validation result. The bundle stays in `output/okf/`;
delivering it elsewhere is the person's act. Never add it to a published package. A rejected bundle
is deleted and rebuilt, never edited.

Shipping a bundle to a consumer is a choice worth recording: suggest a decision in
`maintain-source` that names the consumer and accepts the loss of fidelity.
