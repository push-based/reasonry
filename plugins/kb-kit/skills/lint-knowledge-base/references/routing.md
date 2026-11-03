# Routing

This skill detects. Every fix belongs to a skill that owns the surface. A finding with no route is an
observation, and observations do not get fixed.

## Finding → owner

| Finding | Skill | Mode |
| --- | --- | --- |
| Frontmatter error, malformed link field | `maintain-source` | edit + `validate` |
| Document ready to move status, or aged out unresolved | `maintain-source` | transition |
| Document created in error | `maintain-source` | transition → § Removal |
| Redundancy or contradiction across a group | `maintain-source` | consolidate |
| Missing evidence, or a gap document is needed | `maintain-source` | create |
| Broken or stale cross-reference | `maintain-source` | `references/lifecycle/reference-hygiene.md` |
| Open or untriaged report | `maintain-source` | review-reports |
| Page cites a superseded or archived source | `maintain-wiki` | refresh |
| Accepted ADR with no wiki coverage | `maintain-wiki` | ingest |
| Orphan page, no longer needed | `maintain-wiki` | remove |
| Duplicate scope, weak foundation, task gap | `maintain-wiki` | refresh |
| Artifact cites a retired source | `author-agent-artifact` | re-derive |
| Artifact carries no `_Source:` annotations | `author-agent-artifact` | review and source, or drop the rule |
| Artifact no wiki page points at | `author-agent-artifact` | add the `agent_refs` back-link |
| Stale claim in an authored document | `author-output-document` | re-derive the claim |
| Broken reference or dispatch inside `.claude/` | — | hand-fix; no skill owns this workspace's own tree |
| Orphaned sub-agent, over-long description, unused tool grant | — | hand-fix, per [surface-skills.md](./surface-skills.md) |

## Routes that look wrong and are not

**An artifact citing a dead ADR does not route to `maintain-wiki`.** Refreshing the page that
describes the rule leaves the rule itself in force. The artifact must be re-derived.

**A coverage gap does not route to `maintain-source`.** The ADR is fine; what is missing is the page
derived from it.

**A stale wiki citation does not route to `transition`.** The source transition already happened —
that is why the citation is stale.

## Decision cards

Some findings are not fixes; they are questions only a human can answer. An ADR proposed eleven months
ago is not a defect — nobody has decided. Present each as a card and collect the answers before
routing anything:

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📋 ADR-PROJ-NNNN — Title
Status: proposed (since YYYY-MM-DD — N months stale)
Evidence: "..."
Options:
  [A] Accept as-is
  [B] Reject
  [C] Keep proposed — still relevant, just delayed
  [D] Mark outdated — needs rewrite
  [E] Skip — decide later
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

An accepted answer routes to `maintain-source` transition, which carries the challenge gate. **Never
route a status change as a mechanical fix** — `proposed → accepted` has a mandatory gate, and every
other transition carries extra steps (a banner scope, a blocker note, a reason in Context). A status
change applied as a frontmatter edit skips all of it.

## Order

Route in tier order, and inside a tier, upstream first: `.claude/` before `source/` before `wiki/`
before `output/`.

A wiki refresh run before its source transition lands derives the page from the old decision again,
and an artifact re-derived before its page is refreshed inherits the stale synthesis. Fixing the chain
backwards means fixing it twice.

`.claude/` sits at the head for the same reason one step further back: a skill with a defect writes
the fix wrong. Repair the instructions before running them against the corpus.

**`.claude/` findings have no owning skill.** Every other route hands the finding to a skill with its
own approval gate; this workspace's own tree has none, so these are reported to the human and fixed by
hand. Do not route them to `author-agent-artifact` — that skill authors into `output/ai/` for a
consuming repo and never edits this workspace's configuration, by its own rule.

## Handing off

Give the owning skill the finding, not the diagnosis: the document IDs, the evidence, and what was
expected against what was found. Do not pre-write the fix — each skill has its own approval gate, and
a fix arriving pre-decided bypasses it.
