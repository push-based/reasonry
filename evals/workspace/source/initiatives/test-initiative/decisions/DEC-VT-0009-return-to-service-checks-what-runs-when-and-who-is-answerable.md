---
doc_type: decision
id: DEC-VT-0009
title: "Return-to-service checks: what runs, when, and who is answerable"
summary: "Every network asset that comes back from maintenance clears a fixed set of return-to-service checks before it carries passengers again. The checks run at two occasions, the nightly depot inspection and the quarterly asset audit, and each names the team answerable for it."
status: accepted
initiative: "test-initiative"
tags: ["topic/depots", "topic/rolling-stock", "kind/process"]
owners: ["Depot Engineering"]
reviewers: ["Operations Board"]
date: 2026-09-14
links: []
---

# DEC-VT-0009: Return-to-service checks: what runs, when, and who is answerable

## Context

Trams, points, and substations have gone back into service with known faults because readiness
was judged by whoever was on the night shift, against no fixed list. Two service failures last
quarter traced to the same cause: a check everyone assumed someone else had run.

## Decision

### 1. A fixed set of checks

An asset is ready to return to service when it clears **four checks**:

- **Spare-part currency**: no fitted part is more than two revisions behind the maker's current
  revision.
- **Isolation reversibility**: every electrical isolation applied for the work has a tested
  restore procedure.
- **Fault-budget headroom**: the asset has used less than half of its monthly allowance of
  in-service faults.

Each check is a **gate**: it keeps the asset out of service until it passes. An asset that fails
any of them stays in the depot, whoever asks for it.

### 2. Two occasions

The four checks run at the **nightly depot inspection** and again at the **quarterly asset
audit**.

### 3. Answerability

Each check names one team. Where a check spans teams, the team that maintains the asset is
answerable, not the team that owns the test equipment.

### 4. The quarterly audit

The quarterly audit re-runs the return-to-service checks on the network and files a report. It
covers **four checks**: spare-part currency, isolation reversibility, fault-budget headroom, and
**defect-report closure**, meaning every serious defect from the quarter has a closed report.

The audit's checks are a **gate** in the reporting sense: the audit produces a finding, and the
owning team responds within a month. The audit doesn't keep an asset out of service, because by
audit time the asset is already running.

The audit classifies each asset as **pass** or **fail** and escalates the failures. Assets are
measured against the asset condition index published each quarter, which scores every asset as
**green**, **amber**, or **red**.

## Consequences

### Positive

- Readiness is a property of the asset, not of who is on the night shift.
- A failing check names a team, so the follow-up has an owner before anyone asks.

### Negative

- Four gates on every return to service is real friction, and the spare-part currency gate in
  particular keeps assets out of service for reasons unrelated to the work just done. The board
  accepts this deliberately: the alternative is a gate nobody trusts.
- The quarterly audit duplicates work the nightly inspection already did. It stays because the
  nightly inspection runs in the depot and the audit runs on the network under load, and those
  diverge.

## Alternatives Considered

**A single return-to-service checklist, signed by the shift supervisor.** Rejected. It is the
current practice, and both service failures happened with the checklist signed. A checklist a
person completes under time pressure records intent, not verification. The argument for it is
real and unchanged: it costs nothing to maintain and adapts to an asset no fixed gate
anticipated. The board chooses enforcement over adaptability, knowingly.

**Advisory checks that report but never block.** Rejected for this decision's purpose, though
they fit checks whose false-alarm rate is unknown. Revisit each timetable period if gate friction
proves worse than the failures it prevents.

## Links

- **Related:** none recorded.
