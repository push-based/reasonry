# Challenge gate

Every decision passes this gate before it becomes `accepted`. The gate tests the decision against
the corpus's own history while it is still cheap to change, then asks whether anyone can carry it
out. It ends with the person's answer, not with yours.

The gate is required for `draft → accepted` on a decision and for nothing else. It is enforced by
this skill, not by the tool: a direct `transition_status` call skips it, so accept decisions through
`transition` mode.

Run the gate against the corpus as it stands when the person is about to answer. If the same run
writes other documents, such as an intake plan that holds an open question next to the decision,
write all of them first. Make every call in step 1 again for this gate: a result from earlier in the
run, such as intake's duplicate verdicts, never replaces a check.

## 1. Build the mechanical lists

Run each check with the tools and keep the exact calls: the record names them. Use the candidate's
tags from its frontmatter.

| Check | How | A finding is |
| --- | --- | --- |
| **Reversals** | `list_documents` with the candidate's tags and each status that isn't `live` for decisions (`get_config`), plus `search` on the topic | A retired or rejected decision on the same ground. Read its banner or Context for why it ended |
| **Evidence currency** | `read_document` on each evidence document in the candidate's `links` | A linked evidence document that is `superseded`, or one whose `Last changed` or measurement date makes it doubtful |
| **Open threads** | `list_documents` with `doc_type: question`, the open question type's first status, and the tags, plus `search` on the topic with the same `doc_type` and status: an open question on the same ground can share no tag with the candidate. Then `list_documents` with `doc_type: report`, the report type's first status, and the initiative, with no tag filter: reports carry no tags. Keep the reports whose `related_sources` name the candidate, an ID in its `links`, or a binding decision that shares its tags | An open question this decision answers or should acknowledge, or an open report on the same ground |

## 2. Read for conflicts and applicability

Read only what step 1 found, plus the binding decisions ([statuses.md](./statuses.md)) that share
the candidate's tags.

- **Conflicts.** Does the candidate contradict, or quietly narrow, a binding decision? Run the
  group-reading brief from `sweep-corpus`
  ([brief-group-reader.md](../../../sweep-corpus/references/brief-group-reader.md)) on the
  candidate and those decisions, asking for contradictions only.
- **Applicability.** Run [brief-document-self-consistency-reader.md](../brief-document-self-consistency-reader.md)
  on the candidate. It checks that the decision agrees with itself and that each decision point
  names an actor, a time, and a pass condition. This is the only place that brief runs, once per
  decision.

Both briefs detect only. Check each finding against the documents before you take it to the person.

## 3. Interview

If nobody can answer, as in an unattended run, the gate stops before this step. Report each finding
with its sources and the checks that ran, and leave the decision in its first status. Don't write a
`## Challenge` entry and don't call `transition_status`: an entry without the person's answer reads
as a pass that nobody gave. The gate runs again in full when a person can answer.

Take each finding to the person as its own question, as
[conversation.md](../conversation.md) describes. Give the finding, its sources, and four options
with your recommendation first:

| Option | What happens |
| --- | --- |
| **Keep** | The finding stands as a known tension. The decision names it in Consequences or Open Questions |
| **Fix** | You edit the candidate: a missing link, a sentence that names an older decision the candidate replaces, an actor or pass condition that the decision or its sources already state, a sentence on the tension |
| **Defer** | The decision stays in its first status until the finding is settled. Name what settles it |
| **Reject** | The finding sinks the decision. The decision becomes `rejected` |

If closing a gap needs an actor, a time, or a pass condition that nobody has stated, recommend
Defer. Inventing it at acceptance is authoring, not accepting.

Ask every finding before you edit anything. Then apply all the Fix answers in one editing pass.
Before each edit, find the sections that cite the number, restate the rule, or use the definition
you change, and update them in the same pass. A fix applied on its own breaks what depends on it,
and no second read follows to catch that.

A finding about a **different** document, such as a stale reference or a wrong supersession
elsewhere, isn't fixed here. File it with `report_issue` (`type: contradiction` or `drift`, the IDs in
`related_sources`), dry run first.

When the findings are answered, ask the last question: accept the decision, or not. If no finding
came up, say which checks ran and ask that question directly.

## 4. Record the outcome

After the person's last answer, write the outcome into the decision's `## Challenge` section before
you call `transition_status`:

```markdown
## Challenge

**YYYY-MM-DD.** Checked: <the calls from step 1 and the briefs from step 2>.

| Finding | Sources | Answer |
| --- | --- | --- |
| <one line> | <IDs> | keep / fixed: <what> / deferred: <until what> / rejected |

Outcome: accepted | deferred | rejected.
```

When the gate runs again on a decision it deferred, keep the earlier record. Add a new dated entry,
with its own table and outcome, under the same `## Challenge` heading.

"No findings" counts only when the checks named in the section ran. A challenge that searched badly
and found nothing is worse than none: it reads as a pass.

Then apply the outcome with `transition_status`: `accepted`, `rejected` with the reason in Context,
or no call at all for a deferral. If the decision is accepted and names an older decision that it
replaces, ask next whether to supersede the older one, as its own question in
[transition mode](../modes/mode-transition.md).

## A pre-verdict from a triage pass

A `sweep-corpus` triage row for a provisional decision carries a pre-verdict: the triager's forecast
of this gate. `proceed` means it expects no finding, `proceed with edits` means it expects findings
that a Fix settles, and `hold` means it expects a finding that ends in Defer or Reject. A
pre-verdict never replaces the gate: run every check here, because the corpus can change between the
pass and the answer.
