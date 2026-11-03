# Mode: Author Hook

A hook is a **deterministic guardrail**: code that runs automatically at a lifecycle event and can
block an action. It is the vehicle for intents that must be *enforced*, not merely *stated*.

(Framework-neutral concept. Your agent framework may call these hooks, event handlers, middleware,
or lifecycle callbacks. Event names below are generic — map them to your framework's own.)

---

## When to Use a Hook (vs a Rule)

This is the distinction the whole vehicle turns on:

| | Rule | Hook |
| --- | --- | --- |
| Mechanism | Prose the agent reads and *should* follow | Code that runs and *can block* |
| Reliability | Probabilistic — competes with everything else in context | Deterministic — runs every time |
| Failure mode | Silently ignored under context pressure | Loud (blocks, or errors) |
| Cost | Context tokens, every interaction | Execution time, per event |

**Use a hook when the consequence of the agent not complying is unacceptable** — destructive
commands, secret exfiltration, edits to generated or vendored files, commits that skip validation.

**Use a rule when the guidance shapes judgment** — naming conventions, preferred patterns,
architectural direction. A rule that is merely *often* followed is fine; a guardrail that is merely
often followed is not a guardrail.

> **The misfile this vehicle fixes:** an intent like "never run destructive database commands" filed
> as a Rule becomes unenforceable prose. It reads like protection and provides none.

### Do not author a hook when

- The check needs judgment a script cannot make (that is a sub-agent, or a rule)
- The check is slow — hooks run on every matching event and latency compounds
- The rule has many legitimate exceptions — a guardrail that fires on valid work gets disabled, and
  a disabled guardrail protects nothing

---

## Lifecycle Events

| Generic event | Fires | Typical use |
| --- | --- | --- |
| `before-tool` | Before the agent executes a tool/command | Block dangerous commands, deny writes to protected paths |
| `after-tool` | After a tool completes | Run validation, format, re-lint the touched file |
| `on-stop` | When the agent finishes a turn | Verify the workspace was left valid |
| `on-session-start` | Session begin | Load state, warn about preconditions |

Prefer the **narrowest** event that catches the case. A `before-tool` hook matching only the
relevant tool costs far less than one that inspects every action.

---

## What the Artifact Consists Of

Three files. The skill authors all three; it does **not** install them.

```text
<agent-root>/hooks/<name>/
├── HOOK.md          # contract: what it guards, event, matcher, exit behaviour, bypass
├── <name>.<ext>     # the script itself
└── install.md       # the config stanza the consuming repo adds, verbatim
```

### Installation is a downstream step

Artifacts are authored for a **consuming repo**, so this skill cannot wire the hook — the config
that activates it lives in that repo, not this workspace. `install.md` therefore carries the exact
stanza to add, and the consuming repo applies it (its own harness-config tooling, e.g. an
`update-config`-style skill, does the write).

**Never edit this workspace's own agent settings as a side effect of authoring an artifact.**

---

## HOOK.md Structure

```markdown
# Hook: [Name]

> [One sentence: what this prevents, and what happens when it fires.]

| | |
| --- | --- |
| Event | `before-tool` |
| Matches | [which tools/paths — the narrowest matcher that works] |
| Mode | warn-only \| blocking |
| On trigger | [exact message the developer sees] |
| Bypass | [how to proceed deliberately — see Bypass below] |

## What it guards

[The constraint, and the specific failure it prevents.]
_Source: <ID> §<section>_

## Behaviour

- Exit 0 — allow
- Non-zero — [block / warn], with the message above on stderr

## False positives

[Known legitimate cases that trigger it, and what to do about them.]
```

---

## Ship Warn-Only First

**A new hook starts in warn-only mode.** It prints its message and exits 0 — visible, non-blocking.

Promote it to blocking only after it has run against real work without firing on legitimate
actions. A guardrail that blocks valid work on day one gets disabled within a week, and a disabled
guardrail is worse than none: it is protection everyone believes exists.

State the current mode in `HOOK.md` and what would justify promotion.

---

## Bypass

Every blocking hook needs a deliberate, auditable way through — an environment variable, a flag, a
documented override. Without one, the first false positive at an urgent moment gets solved by
deleting the hook.

A bypass that is *deliberate and visible* is a working guardrail. A hook with no bypass is a hook
with an undocumented bypass: `rm`.

---

## Script Guidelines

- **Fast.** It runs on every matching event. Aim for milliseconds; no network calls.
- **Zero-dependency** where possible — it runs in the consumer's environment, not yours.
- **Fail open, loudly.** If the hook itself errors, allow the action and report the error. A broken
  guardrail must not become a broken workflow.
- **Specific message.** Say what was blocked, why, and what to do instead. `"blocked by policy"` is
  useless; `"writes to generated/ are blocked — edit the template at X and regenerate"` is not.
- **No side effects** in `before-tool`. Inspect and decide; do not mutate.

---

## Naming and Location

- **Directory**: `<agent-root>/hooks/<name>/` — lowercase, hyphenated, names the *guard*
  - Good: `block-destructive-db/`, `protect-generated-files/`
  - Bad: `hook1/`, `checks/`, `misc/`
- **Script**: `<name>.<ext>`, matching the directory

---

## Before You Write — Check for Overlap

List `<agent-root>/hooks/` and read each `HOOK.md` header table. Two hooks on the same event with
overlapping matchers are a debugging problem — the developer cannot tell which one fired.

Also check `<agent-root>/rules/` for a rule stating the same constraint. If one exists, the hook
**replaces** it: delete the prose rule, or reduce it to a pointer at the hook. Keeping both means
spending context on a rule that the hook already enforces deterministically.

---

## Quality Checklist

- [ ] The constraint genuinely needs enforcement, not guidance. _If not:_ author a Rule instead.
- [ ] The check is mechanical — no judgment required. _If not:_ a sub-agent or rule fits better.
- [ ] Event and matcher are the narrowest that catch the case. _If not:_ narrow them; broad matchers tax every interaction.
- [ ] Ships **warn-only**, with promotion criteria stated. _If not:_ downgrade to warn-only.
- [ ] A documented bypass exists. _If not:_ add one — an un-bypassable hook gets deleted.
- [ ] The hook fails open if it errors itself. _If not:_ fix — a broken guard must not block work.
- [ ] The trigger message says what to do next, not just that something was blocked. _If not:_ rewrite it.
- [ ] `install.md` carries the exact stanza, and nothing in this workspace's config was modified. _If not:_ revert the config edit and put the stanza in `install.md`.
- [ ] The guarded constraint carries a `_Source:` annotation naming an admissible source. _If not:_ source it or drop it.
- [ ] No existing rule duplicates the constraint. _If not:_ remove the rule or reduce it to a pointer.
