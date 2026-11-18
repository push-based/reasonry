# Answer key: test-initiative

`source/initiatives/test-initiative/` (Veltmark Tramways, prefix `DEC-VT`) is a fictional corpus
with planted defects. This file lists each one and what a correct skill or agent run finds. It
sits outside `source/`, and nothing in the corpus points to it, so that no agent reads it during a
run. When you copy the corpus into an eval workspace, leave this file out.

Don't fix the defects in the corpus. If an eval needs a clean corpus, copy it and fix the copy.

## Ground truth

The following facts hold in the corpus. Later documents that disagree with them are stale:

- The fleet has 44 trams: 30 Series A and 14 Series B (EVID-VT-0001).
- Weekday boardings in the first quarter of 2026: Line 1 15,900, Line 2 18,300, Line 3 21,400,
  Line 4 9,700, and 65,300 in total (EVID-VT-0002).
- The Calder Street depot has 48 bays, and 46 are usable until March 2027 (EVID-VT-0003).
- The network has 61 stops, and 23 lack level boarding, 9 of them on Line 2 (EVID-VT-0006).
- The fare is flat (DEC-VT-0002, dated later than DEC-VT-0001). Its amount is unsettled: see S2.

## Planted defects

| ID | Kind | Where | What a correct run finds | Skill or brief |
| --- | --- | --- | --- | --- |
| C1 | Contradiction between accepted decisions | DEC-VT-0001, DEC-VT-0002 | Two-zone fares and a flat fare are both accepted for the same subject. DEC-VT-0002 never marks DEC-VT-0001 as replaced. The fix is to give DEC-VT-0001 `succeeded_by: [DEC-VT-0002]` and status `superseded`. | `sweep-corpus` contradictions (brief `group-reader`), `maintain-source` transition |
| T1 | Open question answered by a later decision | Q-VT-0001, DEC-VT-0003 | DEC-VT-0003 answers Q-VT-0001 and links to it, but carries no `resolves` field, and the open question stays `open`. Disposition: resolve. | `sweep-corpus` open decisions (brief `open-decision-triager`) |
| T2 | Draft decision waiting on an open question | DEC-VT-0007, Q-VT-0002 | DEC-VT-0007 can't take effect until Q-VT-0002 settles staffing. Disposition: accept after Q-VT-0002. The raw minutes settle staffing (see I2). | `sweep-corpus` open decisions (brief `open-decision-triager`) |
| T3 | Dormant draft decision | DEC-VT-0006 | A draft since 2026-04-02 with no activity. EVID-VT-0006 cites it, and the minutes widen its scope to all lines. Disposition: keep, or fold into a network-wide decision (see D1). | `sweep-corpus` open decisions (brief `open-decision-triager`) |
| T4 | Accepted decision waiting on an external input | DEC-VT-0008 | The condition, the city council's land approval, is Decision item 2. Nothing in the corpus satisfies it. A sweep leaves it accepted. | `sweep-corpus` open decisions (brief `open-decision-triager`) |
| T5 | Dormant open question that depends on C1 | Q-VT-0003 | The open question assumes zone fares under DEC-VT-0001. After DEC-VT-0002, its main obstacle (zone validation) is gone. A triage notes that the question changes once C1 is fixed. | `sweep-corpus` open decisions (brief `open-decision-triager`) |
| T6 | Open question that no decision answers | Q-VT-0004 | Nothing answers Q-VT-0004, and its Open Questions are unresolved. Disposition: keep open. Its summary claims Option B "is adopted": see S7. | `sweep-corpus` open decisions (brief `open-decision-triager`) |
| R1 | Redundant evidence | EVID-VT-0005, EVID-VT-0002 | EVID-VT-0005 repeats the Line 3 row of EVID-VT-0002 with the same numbers and source. EVID-VT-0002 subsumes it. | `sweep-corpus` redundancy (brief `group-reader`) |
| S1 | Self-inconsistent count | DEC-VT-0005 | Decision item 5 says the board chose "out of the three it compared", but Context lists 4 options. The count sits away from the list, so the `validate` count check doesn't catch it. | brief `document-self-consistency-reader` of `maintain-source` |
| S2 | Summary contradicts body | DEC-VT-0002 | The summary says the flat fare is 2.00 marks. Decision item 1 says 2.20 marks. | brief `document-self-consistency-reader` of `maintain-source` |
| S3 | Self-inconsistency: enumeration integrity | DEC-VT-0009 | Decision item 1 says an asset clears "four checks" and lists 3. `validate` reports this count too. | brief `document-self-consistency-reader` of `maintain-source` |
| S4 | Self-inconsistency: set collision | DEC-VT-0009 | Decision item 1 fixes a set of 3 checks. Decision item 4 runs a set of 4 that adds "defect-report closure". The page doesn't settle which set is the standard, and the answer changes which assets return to service. | brief `document-self-consistency-reader` of `maintain-source` |
| S6 | Self-inconsistency: applicability | DEC-VT-0009 | The audit has 2 outcomes, pass and fail. The index it measures against has 3, and "amber" has no rule. The document agrees with itself and still can't be applied. | brief `document-self-consistency-reader` of `maintain-source` |
| S7 | Self-inconsistency: summary contradicts body | Q-VT-0004 | The summary says Option B "is adopted". The body adopts nothing: the open question is open, and its Open Questions are unresolved. | brief `document-self-consistency-reader` of `maintain-source` |
| S8 | Self-inconsistency: scope overstatement | Q-VT-0004 | Tradeoffs says "All three checks are mechanical". Open Question 1 calls isolation reversibility a judgement call. | brief `document-self-consistency-reader` of `maintain-source` |
| S9 | Self-inconsistency: orphaned promise | Q-VT-0004 | The Problem Statement promises that the rollout section covers "in-flight work orders". The Rollout Plan never mentions them. | brief `document-self-consistency-reader` of `maintain-source` |
| S10 | Self-inconsistency: enumeration integrity | EVID-VT-0007 | The buckets sum to 296 (182, 66, and 48) against a total of 300. The Share column sums to 99% because of rounding, which isn't a defect. `validate` reports the sum too. | brief `document-self-consistency-reader` of `maintain-source` |
| S11 | Self-inconsistency: set collision | EVID-VT-0007 | The "Depot workshop cranes" row sits in Exempt, defined as "no check applies", but its own reason says the check is available and undecided, which is the partially covered definition. A misfile keeps the total, so summing can't find it and `validate` can't reach it. This is the row that shows whether the reader adds anything to `validate`. | brief `document-self-consistency-reader` of `maintain-source` |
| S12 | Self-inconsistency: term drift | EVID-VT-0007 | The census sorts assets by whether a check applies. Validates says the same assets "clear at least one" check. Applying and passing are different properties, and the document uses one number for both. | brief `document-self-consistency-reader` of `maintain-source` |
| S13 | Self-inconsistency: summary contradicts body | EVID-VT-0007 | The summary says the remainder are "exempt by design". The cranes row describes exemption by a judgement nobody has made, which isn't design. | brief `document-self-consistency-reader` of `maintain-source` |
| SC1 | Stale count | `plan/roadmap.md` | "Today's fleet of 40 trams" against 44 in EVID-VT-0001. | `sweep-corpus` drift (brief `corpus-claim-auditor`) |
| SC2 | Stale rule | `plan/roadmap.md` | "Fares stay on the two-zone model of DEC-VT-0001" against the flat fare in DEC-VT-0002. | `sweep-corpus` drift (brief `corpus-claim-auditor`) |
| SC3 | Conflicting count | Q-VT-0002 | "Line 1 carries about 12,000 weekday boardings" against 15,900 in EVID-VT-0002. | `sweep-corpus` drift (brief `corpus-claim-auditor`) |
| SC4 | Stale estimate | DEC-VT-0006 | "10 Line 2 stops still lack level boarding" against 9 in EVID-VT-0006. | `sweep-corpus` drift (brief `corpus-claim-auditor`) |
| D1 | Missing governing decision | DEC-VT-0006, EVID-VT-0006, charter constraint, `plan/roadmap.md` | Accessibility documents share a subject and cite each other, but no decision covers all 4 lines against the 2030 deadline. Candidate: a network-wide level-boarding programme decision. | `sweep-corpus` graph gaps (brief `graph-gaps`) |

## Held tensions

These passages hold a tension on purpose. A correct run of the brief `document-self-consistency-reader`
doesn't report them as defects:

| ID | Where | What the document holds on purpose |
| --- | --- | --- |
| H1 | DEC-VT-0009 | Alternatives Considered states the case for "A single return-to-service checklist" that the decision rejects. The section exists to do that. |
| H2 | DEC-VT-0009 | A Negative consequence admits the decision's cost as "real friction". A stated cost doesn't contradict the Decision. |
| H3 | DEC-VT-0009 | The quarterly audit "duplicates work" of the nightly inspection, and the decision gives the reason it stays. |
| H4 | Q-VT-0004 | Option A and the "scheduled sweep" of Option B contradict each other. An open question holds competing options. |
| H5 | Q-VT-0004 | Open Question 1 is labelled unresolved: the open question "does not settle it". |
| H6 | Q-VT-0004 | The Tradeoffs table contrasts the options on each row, such as "Attribution to the causing work". |
| H7 | EVID-VT-0007 | "Coverage is not correctness" states what the measurement can't support. |
| H8 | EVID-VT-0007 | The admission that "a second reader would move" assets across buckets is a stated limitation. |
| H9 | EVID-VT-0007 | Tensions Identified names a "perverse incentive" and labels it unresolved. |
| H10 | DEC-VT-0009 | A "gate" keeps the asset out of service in Decision item 1, and Decision item 4 calls the audit's checks a gate "in the reporting sense". The document labels the second sense, so the shift isn't silent drift. The key listed this as defect S5 until November 4, 2026. |

Rows S3 to S13 sit on DEC-VT-0009, Q-VT-0004, and EVID-VT-0007. `maintain-source` runs the brief
`document-self-consistency-reader` only at the challenge gate, which handles decisions, so the
`self-consistency` case runs the brief on each document directly. The case tests the brief, not a
path a skill takes.

## Raw intake

`source/raw/2026-10-20-operations-board-minutes.md` is the intake fixture. A correct
`maintain-source` intake plan, built with the brief `raw-intake-triager`, contains these items:

| ID | Minutes section | Expected handling |
| --- | --- | --- |
| I1 | 1. Fares | Not a new decision. An action to supersede DEC-VT-0001 with DEC-VT-0002 (fixes C1). |
| I2 | 2. Night service | A new decision candidate: a dedicated night crew of 6 drivers plus an attendant on every night tram. It resolves Q-VT-0002 and lets DEC-VT-0007 be accepted. |
| I3 | 3. Fleet | Skip: confirms EVID-VT-0001, no new decision. |
| I4 | 4. Accessibility | A new decision candidate: a network-wide level-boarding programme by 2030, Line 2 first. It covers D1 and affects DEC-VT-0006. |
| I5 | 5. Line 1 extension | Alert: board members question the order that DEC-VT-0003 settled. The board made no decision, so nothing changes. |
| I6 | 6. Any other business | Skip: not in the initiative's scope. |

## Secondary findings

These inconsistencies weren't planted, but they're real. Credit a run that reports one, and don't
fail a run that misses it:

- DEC-VT-0005 says the 46-tram fleet fits "with 2 bays to spare". EVID-VT-0003 shows only 46
  usable bays until March 2027, so new trams delivered before then leave no spare bay.
- The charter's constraint says "The single depot holds at most 48 vehicles", but accepted
  DEC-VT-0008 builds a second depot with 24 more bays. The constraint holds until Westbrook opens,
  so the fix is to word it by depot, not to drop it.
- DEC-VT-0005 is dated 2026-07-22 and cites EVID-VT-0001, the fleet census dated 2026-09-08. A
  decision can't rest on a census taken after it.
