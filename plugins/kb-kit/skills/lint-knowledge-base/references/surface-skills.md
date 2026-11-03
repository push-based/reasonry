# Surface: `.claude/`

The workspace's own skills and sub-agents. Assumes SKILL.md Step 1 has run.

**This surface was exempt from its own apparatus.** Every other surface is swept by instructions that
live here; nothing swept the instructions. The defect that proved it: `maintain-source/SKILL.md`
announced "Four groups" above a three-row table — `enumeration_integrity`, the first class
`document-self-consistency-reader` exists to catch, sitting in the file that dispatches it.

Unlike `source/` and `wiki/`, nothing here is in the MCP index. Every check is filesystem-based.

## 1. Referential integrity

Deterministic. Run the script, do not read for it:

```bash
node <the author-agent-artifact skill's directory>/scripts/verify-artifact.mjs .claude --quiet
```

Exit 1 is a **blocker** — a skill pointing at a reference file that does not exist sends the reader
nowhere at the moment it needs the detail. Paste the real output; exit 2 means the sweep did not run.

## 2. Dispatch wiring

Both directions, because each has its own failure.

| Check | How | Tier |
| --- | --- | --- |
| Every agent in `.claude/agents/` is dispatched by some skill | grep each agent's `name:` across `.claude/skills/` | **should fix** — an undispatched agent still costs its description in every session |
| Every agent a skill dispatches exists | grep dispatched names against `.claude/agents/*.md` | **blocker** — the dispatch fails at run time |
| No skill instructs a tool call that is not a real tool | look for invented function names in dispatch prose | **blocker** |

An orphaned agent is the quieter of the two and the one that persists: it never errors, it just
loads. `publication-safety-auditor` sat orphaned while its own frontmatter named the skill that was
supposed to call it.

## 3. Always-loaded cost

Frontmatter `description` on every skill and agent enters context before any work starts.

```bash
for f in .claude/agents/*.md .claude/skills/*/SKILL.md; do
  echo "$(awk '/^description:/,/^(tools|argument-hint|---)/' "$f" | wc -w)  $f"
done | sort -rn
```

A description must let the model **select** the artifact. It must not carry the method — that is what
the body is for. Flag anything over ~100 words as **nice to have**, and report the total.

## 4. Tool grants

For each agent, diff the `tools:` frontmatter against the tools its body actually names.

A granted-but-unused tool is **nice to have** on its own. It matters because the narrow grant is the
only scope control a sub-agent has that is enforced rather than promised — see
`document-self-consistency-reader`, whose grant excludes every cross-document tool precisely so the
single-document rule cannot be broken by a well-meaning agent.

Every agent states its grant and each tool's purpose in a § Tools section. A tool in `tools:` that is
absent from that section is the finding.

## 5. Cross-skill rules that disagree silently

**Skills are self-contained on purpose.** Each ships to its own deployment, so a skill that reaches
into a sibling's tree — or into a shared file outside itself — stops being portable and couples to a
layout it cannot see change. `maintain-source` § Reference Layout states the same rule for sub-agents.
So a rule spanning several skills is **restated in each**, and that is correct.

Duplication is therefore not the finding. These are:

| Finding | Tier | Why |
| --- | --- | --- |
| Two copies of a rule disagree, and **neither names the difference** | **should fix** | Unreadable as decision or defect. The reader cannot tell which copy is stale |
| A copy asserts the copies **cannot** diverge | **blocker** | The claim suppresses the check. It is false the moment anyone edits one side |
| A copy diverges and **says so, with the reason** | ✅ | This is the target state |

The live example: `author-agent-artifact` bans RFC citations outright; `author-output-document`
permits one narrow form. That split is deliberate — enforcement versus description — and each file
now names the other and says why. Before that, the permissive copy opened with "the same rule
`author-agent-artifact` applies, so the two skills cannot drift apart", which was false and hid a
real, intended difference behind it.

Check the pairs, not the count. Grep a load-bearing rule across `.claude/skills/`, read every hit, and
ask only: where they differ, does each side **say** they differ?

## 6. Self-consistency

Run `document-self-consistency-reader` against any `SKILL.md` edited since the last sweep, with
`doc_kind: source`. Its six core classes apply unchanged: a skill that announces four groups and
lists three, or defines a term two ways across modes, misleads exactly as a document does.

One dispatch per file. Do not re-read after fixing — the reader's own § Why there is no second read
carries the measurement.

## When the surface is clean

Say so with the numbers: references resolved, agents wired, description word count, grants matched.
A bare ✅ here is indistinguishable from a sweep that did not run.
