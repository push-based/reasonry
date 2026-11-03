# OKF v0.2 Synthesis Contract (v2)

The single source of truth for how a bundle is derived from the corpus. **The unit of a
bundle is the concept, not the document**: each concept file is synthesized, current-state
knowledge — never a verbatim copy of an internal decision record. Contract v2; v1 (the
verbatim projection) is retired.

Pinned to the Open Knowledge Format specification **v0.2**:
`https://raw.githubusercontent.com/GoogleCloudPlatform/knowledge-catalog/main/okf/SPEC.md`
(v0.2 read in full 2026-07-25). **Phase 3 re-checks the declared version at HEAD on every
build; on drift, re-pin this file before shipping.**

## The three rules everything else follows from

1. **Synthesize, never copy.** A concept file states what holds *now* — the rule, the
   architecture, the procedure — written for the bundle's consumer. No ADR genre travels:
   no Context/Decision/Consequences headings, no challenge sections, no negotiation
   history, no supersession banners.
2. **Current state only.** Superseded, rejected, and archived documents never contribute;
   where a selected topic's history involves supersession, resolve to the current winner
   and synthesize from that. Open/draft material is excluded by default; the operator may
   explicitly include an in-flux concept, which then ships as `status: draft`.
3. **Provenance is honest but unobtrusive.** Which documents fed each concept is recorded
   in `log.md` (full IDs). Concept bodies cite sources by title in a closing `Sources`
   line — internal engine IDs stay out of concept bodies by default (the operator may opt
   in for a consumer that can resolve them).

## File identity (spec §2)

- Concept identity is the file path within the bundle minus `.md`. **Never emit an `id`
  frontmatter key** — OKF defines none for concepts.
- Filename: a concept slug (`token-architecture.md`, `review-standards.md`).
  Multi-initiative bundles: `/<initiative-slug>/<concept-slug>.md`.
- Reserved filenames `index.md` and `log.md` are never used for concepts.

## Frontmatter per concept

| Key | Rule |
| --- | --- |
| `type` | Concept kind, descriptive (§11 tolerates any value): `Policy` · `Standard` · `Architecture` · `Guide` · `Playbook` · `Reference` |
| `title` | The concept's name. No engine IDs |
| `description` | 1–2 sentences, written fresh for the concept |
| `tags` | Union of the source documents' tags, as-is (per-initiative vocabularies travel unmapped) |
| `status` | `stable` for settled knowledge (the default case); `draft` only for an explicitly included in-flux concept. Always emit the key (§5.4: absent means stable) |
| `generated` | `{at: <build date>, by: "process:build-okf-bundle/2"}` (§5.2 actor convention) |
| `sources[]` | Only genuine pinned external URLs drawn from the feeding documents (repo@commit, spec file); each entry carries `resource` (+ `title`). Internal documents are never `sources` entries — they trace through `log.md` |
| `stale_after` | Unset by default; the operator may set it per bundle |
| `verified` | Never emitted — the corpus records no per-document verifier |

## Body per concept

1. Synthesized prose: the current rule and how to apply it, in the consumer's terms.
   Concrete values, names, and code identifiers from the sources carry over exactly;
   framing and structure are written fresh. Keep each concept to one concept.
2. Cross-links between concepts: absolute bundle-relative markdown links
   (`[<title>](/<path>.md>`) — the §6.1 recommended form and the only form emitted. Never
   `[[wikilinks]]`, never relative `../` paths, never a link that escapes the bundle root.
3. Closing `Sources:` line naming the governing documents by title (IDs only if the
   operator opted in). Anything cited but not synthesized into the bundle is named as
   outside material, not linked.
4. Wiki pages are already synthesis: reuse their content freely, re-shaped to the
   concept cut, and credit them in `log.md` like any other source.

## Reserved files (spec §8)

- **Root `index.md`** — frontmatter with exactly one key: `okf_version: "0.2"`. Body: what
  this bundle is, the honesty note, and a table of contents (absolute bundle-relative
  links). Subdirectory `index.md` files: **no frontmatter**, listing only.
- **Root `log.md`** — the generation record and the provenance trace: build date,
  consumer, approved concept manifest, **per-concept source-document IDs**, spec version
  checked, validation report, exclusion list (superseded/open material left out and why).

## Honesty note (verbatim template — required in every bundle)

> **About this bundle.** This is a synthesized, current-state snapshot of a governed
> knowledge corpus, generated on {date} for {consumer}. Each concept page distills what
> holds today; superseded and in-flux decisions are excluded by design, and the full
> source trace per concept is in `log.md`. The bundle is derived and regenerable — treat
> the source corpus, not this bundle, as the record. Cross-links use absolute
> bundle-relative paths (`/path.md`) per OKF v0.2 §6.1, and every link resolves inside
> this bundle. Spec version checked at build time: OKF {version} at {spec-check-date}.

## Validation checklist (Phase 3)

- [ ] Spec at HEAD still declares the pinned version
- [ ] Every `.md` parses; every frontmatter block has non-empty `type`; `status` explicit
- [ ] Root `index.md` carries only `okf_version`; no other index carries frontmatter
- [ ] Zero broken intra-bundle links; zero paths escaping the bundle root; zero `[[…]]`
- [ ] No `id`/`owners`/`reviewers`/`links` key in any concept frontmatter
- [ ] **No ADR genre leaked**: no Context/Decision/Consequences headings, no supersession
      banners, no challenge/negotiation text, and — unless opted in — no engine IDs in
      any concept body
- [ ] **Current-state check**: no concept describes a superseded rule as live; every
      excluded superseded/open source is listed in `log.md` with its reason
- [ ] Honesty note present with all `{…}` slots filled; `log.md` carries the manifest,
      the per-concept source trace, and this report
