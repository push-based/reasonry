---
doc_type: question
id: Q-VT-0004
title: "Should return-to-service checks move into the maintenance work order?"
summary: "Return-to-service checks run as a separate step after the maintenance work order closes. This proposes folding them into the work order itself. Option B, a scheduled sweep decoupled from the work order, is adopted, since it keeps work-order turnaround flat while still catching drift within a day."
status: open
initiative: "test-initiative"
tags: ["topic/depots", "kind/process"]
owners: ["Depot Engineering"]
reviewers: ["Operations Board"]
date: 2026-09-21
links: [DEC-VT-0009]
---

# Q-VT-0004: Should return-to-service checks move into the maintenance work order?

## Summary

Return-to-service checks run as a step after the work order closes, on an asset the depot has
already released to the service roster. A check that fails therefore fails after the asset is
available to run, which is the wrong moment to learn it.

Moving the checks into the work order means an asset that fails is never released at all.

## Problem Statement

The separate step has three costs: a failing asset is already on the service roster, the
failure is attributed to the asset rather than to the work that caused it, and the result
arrives long after the fitter has moved on to another job.

Moving open work orders through the transition isn't trivial, and the rollout section covers how
in-flight work orders are handled.

## Goals

- No asset carries passengers after failing a return-to-service check.
- A failed check reaches the team whose work caused it.

## Non-Goals

- Changing which checks run. DEC-VT-0009 fixes the set.

## Proposal

### Option A: Fold the checks into the work order

Each check becomes a work-order task. A failing check keeps the work order open, and the asset
isn't released.

**Argument:** the failure lands on the work that caused it, while the fitter is still on the
job. No failing asset ever reaches the service roster.

**Cost:** work-order turnaround rises by whatever the slowest check costs, on every work order,
including the many that would have passed.

### Option B: A scheduled sweep, decoupled from the work order

Leave the work order alone. Run the checks each night on whatever the depot has released, and
open a defect against the owning team when one fails.

**Argument:** work-order turnaround stays flat. The checks can take as long as they need.

**Cost:** a failing asset is on the service roster for up to a full sweep interval, which is the
problem this RFC opens with. Option A doesn't have this cost, and that is the axis the two
options differ on.

## Tradeoffs

| Dimension | A: in the work order | B: scheduled sweep |
| --- | --- | --- |
| Failing asset ever on the roster | No | Yes, up to one interval |
| Turnaround impact | Rises on every work order | None |
| Attribution to the causing work | Direct | Lost |

**All three checks are mechanical**, so either option can run them without a person in the loop.

## Rollout Plan

1. Run the new path in shadow mode for one timetable period, reporting only.
2. Compare its findings against the separate step.
3. Make it blocking after the two agree for a full timetable period.

## Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Check time makes turnaround unworkable | Medium | Measure in shadow mode before making it blocking |
| A flaky check keeps healthy assets in the depot | High | Set aside any check that fails twice on the same asset state |

## Open Questions

1. **Which checks are mechanical?** Spare-part currency and fault-budget headroom are
   arithmetic. Isolation reversibility requires reading the restore procedure and judging
   whether it returns the asset to its prior state, which is a judgement call and not a
   computation. This is unresolved and the RFC does not settle it.
2. Does the shadow-mode comparison need a full timetable period, or is one week enough to show
   agreement?
