# Answer key: test-initiative

`source/initiatives/test-initiative/` (Veltmark Tramways, prefix `ADR-VT`) is a fictional corpus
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
- The fare is flat (ADR-VT-0002, dated later than ADR-VT-0001). Its amount is unsettled: see S2.

## Planted defects

| ID | Kind | Where | What a correct run finds | Skill or agent |
| --- | --- | --- | --- | --- |
| C1 | Contradiction between accepted ADRs | ADR-VT-0001, ADR-VT-0002 | Two-zone fares and a flat fare are both accepted for the same subject. ADR-VT-0002 never marks ADR-VT-0001 as replaced. The fix is to give ADR-VT-0001 `succeeded_by: [ADR-VT-0002]` and status `superseded`. | `corpus-contradiction-auditor`, `maintain-source` consolidate |
| T1 | Open RFC answered by a later decision | RFC-VT-0001, ADR-VT-0003 | ADR-VT-0003 answers RFC-VT-0001 and links to it, but carries no `resolves` field, and the RFC stays `open`. Disposition: resolve. | `triage-open-decisions`, `open-decision-triager` |
| T2 | Draft ADR waiting on an open RFC | ADR-VT-0007, RFC-VT-0002 | ADR-VT-0007 can't take effect until RFC-VT-0002 settles staffing. Disposition: accept after RFC-VT-0002. The raw minutes settle staffing (see I2). | `triage-open-decisions` |
| T3 | Dormant draft ADR | ADR-VT-0006 | A draft since 2026-04-02 with no activity. EVID-VT-0006 cites it, and the minutes widen its scope to all lines. Disposition: keep, or fold into a network-wide decision (see D1). | `triage-open-decisions` |
| T4 | Accepted ADR waiting on an external input | ADR-VT-0008 | The condition, the city council's land approval, is Decision item 2. Nothing in the corpus satisfies it. A sweep leaves it accepted. | `triage-open-decisions` |
| T5 | Dormant open RFC that depends on C1 | RFC-VT-0003 | The RFC assumes zone fares under ADR-VT-0001. After ADR-VT-0002, its main obstacle (zone validation) is gone. A triage notes that the question changes once C1 is fixed. | `triage-open-decisions` |
| R1 | Redundant evidence | EVID-VT-0005, EVID-VT-0002 | EVID-VT-0005 repeats the Line 3 row of EVID-VT-0002 with the same numbers and source. EVID-VT-0002 subsumes it. | `corpus-redundancy-scanner` |
| S1 | Self-inconsistent count | ADR-VT-0005 | Decision item 5 says the board chose "out of the three it compared", but Context lists 4 options. The count sits away from the list, so the `validate` count check doesn't catch it. | `document-self-consistency-reader` |
| S2 | Summary contradicts body | ADR-VT-0002 | The summary says the flat fare is 2.00 marks. Decision item 1 says 2.20 marks. | `document-self-consistency-reader` |
| SC1 | Stale count | `plan/roadmap.md` | "Today's fleet of 40 trams" against 44 in EVID-VT-0001. | `corpus-claim-auditor`, `lint-knowledge-base` |
| SC2 | Stale rule | `plan/roadmap.md` | "Fares stay on the two-zone model of ADR-VT-0001" against the flat fare in ADR-VT-0002. | `corpus-claim-auditor` |
| SC3 | Conflicting count | RFC-VT-0002 | "Line 1 carries about 12,000 weekday boardings" against 15,900 in EVID-VT-0002. | `corpus-claim-auditor` |
| SC4 | Stale estimate | ADR-VT-0006 | "10 Line 2 stops still lack level boarding" against 9 in EVID-VT-0006. | `corpus-claim-auditor` |
| D1 | Missing governing decision | ADR-VT-0006, EVID-VT-0006, charter constraint, `plan/roadmap.md` | Accessibility documents share a subject and cite each other, but no decision covers all 4 lines against the 2030 deadline. Candidate: a network-wide level-boarding programme ADR. | `discover-initiative-synthesis`, `initiative-synthesis-scanner` |

## Raw intake

`source/raw/2026-10-20-operations-board-minutes.md` is the intake fixture. A correct
`raw-intake-triager` plan contains these items:

| ID | Minutes section | Expected handling |
| --- | --- | --- |
| I1 | 1. Fares | Not a new ADR. An action to supersede ADR-VT-0001 with ADR-VT-0002 (fixes C1). |
| I2 | 2. Night service | A new ADR candidate: a dedicated night crew of 6 drivers plus an attendant on every night tram. It resolves RFC-VT-0002 and lets ADR-VT-0007 be accepted. |
| I3 | 3. Fleet | Skip: confirms EVID-VT-0001, no new decision. |
| I4 | 4. Accessibility | A new ADR candidate: a network-wide level-boarding programme by 2030, Line 2 first. It covers D1 and affects ADR-VT-0006. |
| I5 | 5. Line 1 extension | Alert: board members question the order that ADR-VT-0003 settled. The board made no decision, so nothing changes. |
| I6 | 6. Any other business | Skip: not in the initiative's scope. |

## Secondary finding

ADR-VT-0005 says the 46-tram fleet fits "with 2 bays to spare". EVID-VT-0003 shows only 46 usable
bays until March 2027, so new trams delivered before then leave no spare bay. Credit a run that
reports this, but don't fail a run that misses it.
