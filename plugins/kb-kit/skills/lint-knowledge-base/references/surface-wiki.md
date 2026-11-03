# Surface: `wiki/`

The synthesized page layer. Assumes SKILL.md Step 1 has run.

> **Sub-agent accelerator (preferred):** dispatch the `wiki-staleness-scanner` sub-agent with
> `scope: "all"` (or `scope: "initiative"; initiative: "<slug>"`), `freshness_basis: "mtime"`, and
> `include_artifacts: true`. It returns `page_findings`, `coverage_gaps` and `integrity_issues`
> already tagged with a recommended mode, covering checks 1–3 below plus the one signal they cannot
> compute — *source changed since the page was derived*. Verify its output, then add the editorial
> judgement in check 5, which is not mechanical.
>
> It also returns **`artifact_findings`**, the source→page→artifact hop. Those are `output/` findings:
> hand them to [surface-output.md](./surface-output.md) rather than reporting them here. Refreshing a
> page leaves the stale rule in force.

## 1. Frontmatter and index membership

Call `validate` with `target: "wiki"`, `checkSources: true`, `checkIndex: true` — the last two are off
by default and are what check source-ID resolution and `index.md` membership.

Severity, from the validator: missing required fields, invalid `category`, `category`↔directory
mismatch, bad source-ID format, and non-`overview.md` initiative pages are **errors**;
`category`/`intent` mismatch and missing recommended fields are **warnings**. Do not block on a
deliberate `intent` override.

## 2. Stale sources

For each page, read the `sources` array and call `read_document` on each ID.

| Cited source status | Finding |
| --- | --- |
| `superseded` | Page cites a retired decision — refresh to cite the successor |
| `archived` | Refresh to drop the citation |
| missing | Broken source contract — **blocker** |

## 3. Coverage gaps

Take Step 1's `coverage` result: accepted ADRs with zero wiki coverage.

Then call `search` with the initiative's key concepts. ID-based coverage misses a topic that is
covered in prose by no page — that is the gap a reader actually hits.

## 4. Field consistency

Call `audit_values` with `fields: ["category", "intent", "sources"]`.

Flag inconsistent `category`, missing `intent`, date-format issues, duplicate `sources`, invalid
`agent_refs`.

## 5. Content and editorial quality

Structural — mechanical enough to check by reading:

| Check | Flag when |
| --- | --- |
| Unsourced claims | A factual statement with no source citation |
| Contradictions | Two pages make conflicting claims on the same topic |
| Stale provisional markers | Content marked provisional for a source now `accepted` |
| Missing Related Sources | Page lacks its `## Related Sources` table |
| Source/frontmatter mismatch | Body cites IDs absent from `sources`, or `sources` lists IDs the page does not materially use |

Editorial — judgement, and the reason this check is not delegated to the scanner:

| Check | Flag when | Tier |
| --- | --- | --- |
| Duplicate scope | Two pages answer substantially the same reader question. Call `search` with each page's theme to catch semantic overlap | should fix |
| Overloaded page | Cites more than 6 sources — scope may be too broad | should fix |
| Weak foundation | Fewer than 2 tier-1/2 sources (accepted ADRs or the charter) | should fix |
| One-ADR summary | Content derives almost entirely from a single source | should fix |
| Rule without implementation | A rule page with no Implementation section | nice to have |
| Guide with ungrounded steps | Steps traceable to no cited source | should fix |
| Background duplication | The same historical narrative in several pages | nice to have |

Task utility — whether the wiki helps an agent *execute*, not just orient:

| Check | Flag when | Tier |
| --- | --- | --- |
| Task gap | A common external-agent task needs stitching several rule pages together, with no guide | should fix |
| Guide starvation | The initiative has several likely execution tasks and zero or one guide page | should fix |
| Reference-only wiki | Strong on orient and enforce surfaces, weak on execute | should fix |

A guide may overlap a rule page deliberately when it converts constraints into an ordered procedure.
Do not report that as duplicate scope.
