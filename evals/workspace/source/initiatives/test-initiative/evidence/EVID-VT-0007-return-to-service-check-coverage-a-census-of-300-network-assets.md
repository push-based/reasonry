---
doc_type: evidence
id: EVID-VT-0007
title: "Return-to-service check coverage: a census of 300 network assets by check applicability"
summary: "Census of every maintained asset on the network against the four return-to-service checks, classified by whether each check applies. 61% of assets are fully covered, 22% are partially covered, and the remainder are exempt by design."
status: active
initiative: "test-initiative"
tags: ["topic/depots", "kind/evidence"]
owners: ["Depot Engineering"]
reviewers: ["Operations Board"]
date: 2026-09-28
links: [DEC-VT-0009]
---

# EVID-VT-0007: Return-to-service check coverage: a census of 300 network assets by check applicability

> **Provenance: first-party, directly measured.** Counted 2026-09-28 against the asset register
> as it stood that day.

## What This Evidence Is

DEC-VT-0009 fixes four return-to-service checks and states that each names an answerable team.
Nobody had measured how much of the network the four reach. This is that count.

## How to Reproduce

1. Take the asset register as of the measurement date.
2. For each asset, apply each of the four checks and record whether it **applies**, **does not
   apply**, or **can't be determined without reading the asset's maintenance plan**.
3. Read each row's stated reason back against the definition of the bucket it is filed under.
   A row whose reason restates a different bucket's definition is misfiled, and a misfile keeps
   the total the same, so no amount of summing reveals one.
4. Reconcile the buckets against the register total before reporting anything.

## Result

Measured 2026-09-28. Register: **300 assets**.

### Census by bucket

| Bucket | Assets | Share | Meaning |
| ------ | -----: | ----: | ------- |
| **Fully covered** | 182 | 61% | all four checks apply and are in use |
| **Partially covered** | 66 | 22% | at least one check applies, at least one does not |
| **Exempt** | 48 | 16% | no check applies |
| **Total** | **300** | **100%** | reconciles to the register count |

### Fully covered: 182 assets

| Class of asset | Assets | Why every check applies |
| -------------- | -----: | ----------------------- |
| Trams | 44 | Fitted parts, electrical isolation during work, and a fault allowance |
| Points and crossings | 138 | Same maintenance path; fault allowance counted per switch movement |

### Exempt: 48 assets

Itemized because an exempt bucket nobody can inspect is an exempt bucket nobody can argue with.

| Class of asset | Assets | Why nothing applies |
| -------------- | -----: | ------------------- |
| Passenger shelters | 27 | No fitted parts with revisions, no isolation, no fault allowance |
| Leased substation transformers | 14 | The supplier maintains them under contract, so no check of ours can run |
| Depot workshop cranes | 7 | A fault allowance is defined for them and tracked, but the threshold is a judgement nobody has made, so the check is available and undecided |

## Interpretation

### Validates

- **DEC-VT-0009's four checks reach a clear majority of the network.** 182 of 300 assets clear
  all four, and a further 66 clear at least one.

### Does Not Validate

- **Coverage is not correctness.** The census shows that a check applies, never that it has a
  sensible threshold or that anyone acts on its result. It has no before and after, no link to
  service failures, and no control.
- **One register, one measurement, one counter.** The person who wrote the checks also drew the
  bucket boundaries, and a second reader would move assets across them.

### Tensions Identified

- **The exempt bucket rewards assets that avoid a fault allowance.** An asset with no fault
  allowance is exempt from the fault-budget check, so the cheapest route to a clean readiness
  score is to define no allowance at all. This is a real perverse incentive, it isn't resolved
  here, and it might argue for treating "exempt" as a finding rather than a pass.

## Source & Provenance

Depot engineering team count against the asset register, September 2026.

## Links

- **Related:** DEC-VT-0009.
