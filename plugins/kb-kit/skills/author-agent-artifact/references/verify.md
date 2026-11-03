# Phase: Verify

Run after the artifact is written, before confirming it to the user. This is the floor, not the
ceiling — it checks that the artifact is *internally sound*, not that it is *good*.

The gate exists because an authored artifact can ship a pointer to something that does not exist —
including a pointer to its own mandatory verification step — and nothing downstream notices. An
agent re-reading its own output to check its links is the failure mode, not the fix.

---

## Check 1 — Referential integrity (all artifact types, mandatory)

Deterministic, so it is delegated to a script rather than to your own reading:

```bash
node <this skill's directory>/scripts/verify-artifact.mjs <artifact-path>
```

`<artifact-path>` is the file or directory just authored (e.g.
`output/ai/my-initiative-agent/skills/foo`). Add `--quiet` to print only failures.

| Exit | Meaning |
| ---- | ------- |
| 0    | Every reference resolved — proceed |
| 1    | At least one broken reference — **fix and re-run** |
| 2    | Usage error (bad path, no markdown found) |

**Paste the real output into your reasoning. Do not summarise it as "checks passed."** The exit code
is the verdict; your reading of the artifact is not.

### What it checks

- **Markdown links** — `[text](./references/foo.md)` — resolved against the containing file
- **Backticked relative paths** — `` `./assets/template.md` `` — paths the artifact names without
  linking

### What it deliberately ignores

Fenced code blocks (illustrations, not pointers) · external URLs · pure `#anchors` · absolute paths ·
placeholders (`<slug>`, `{name}`, globs, `...`) · backticked paths without a `./` or `../` prefix,
which are workspace-root references or prose examples rather than pointers this file makes.

That last exclusion is deliberate: it trades a few missed prose references for near-zero false
positives. **A check that cries wolf gets ignored, which is the same outcome as no check.**

### If it fails

Fix the artifact, not the check. Either the target file was never written (write it) or the path is
wrong (correct it). Never satisfy the check by deleting the reference unless the thing referenced
genuinely should not exist — a dangling pointer usually means a file you intended to author is
missing.

---

## Check 2 — Invariant preservation (rewrites of existing artifacts only)

Skip when authoring something new.

When the artifact **replaces or edits an existing one**, load-bearing content must survive the edit.
Before/after, confirm:

- [ ] Every rule ID present before is still present, or its removal is deliberate and stated
- [ ] Every `_Source:` annotation survived — a rewrite that drops provenance turns a sourced rule
      into an unsourced one
- [ ] Blocking/mandatory steps (gates, STOPs, approval points) were not softened or dropped

If any is missing and its removal was *not* deliberate, restore it. If removal *was* deliberate,
say so explicitly in the Confirm message — a silently dropped gate is the worst outcome here.

---

## Out of scope

This phase does **not** run evals, judge quality, test behaviour, or compare the artifact against a
benchmark. A full eval harness (frozen fixtures, LLM-judge, recall metrics) is a separate capability
with its own design; do not grow this gate into one. Integrity and invariants only.

---

## Standing lint

The script takes any path, so it also runs over a whole tree rather than a single new artifact:

```bash
node <this skill's directory>/scripts/verify-artifact.mjs .claude/skills --quiet
```

Useful for catching reference rot across artifacts authored earlier, and cheap enough to run in CI.
