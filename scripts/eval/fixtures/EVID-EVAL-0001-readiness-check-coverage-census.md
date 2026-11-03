---
doc_type: evidence
id: EVID-EVAL-0001
title: "Readiness-check coverage: a census of 300 services by check applicability"
summary: "Census of every service in the estate against the four readiness checks, classified by whether each check applies. 61% of services are fully covered, 22% are partially covered, and the remainder are exempt by design."
status: draft
initiative: "eval-fixture"
tags: ["topic/governance", "kind/evidence"]
owners: ["Team Alpha"]
reviewers: []
date: 2026-01-03
links:
  related: []
---

# EVID-EVAL-0001: Readiness-check coverage: a census of 300 services by check applicability

> **Provenance — first-party, directly measured.** Counted 2026-01-03 against the
> service registry at the commit then current.

## What This Evidence Is

`ADR-EVAL-0001` fixes four readiness checks and asserts each names an answerable team.
Nobody had measured how much of the estate the four actually reach. This is that count.

## How to Reproduce

1. Take the service registry as of the measurement date.
2. For each service, apply each of the four checks and record whether it **applies**,
   **does not apply**, or **cannot be determined without reading the service's config**.
3. Read each row's stated reason back against the bucket definition you filed it under.
   A row whose justification restates a *different* bucket's definition is misfiled, and
   a misfile is total-preserving — no amount of summing will reveal one.
4. Reconcile the buckets against the registry total before reporting anything.

## Result

Measured 2026-01-03. Estate: **300 services**.

### Census by bucket

| Bucket | Services | Share | Meaning |
| ------ | -------: | ----: | ------- |
| **Fully covered** | 182 | 61% | all four checks apply and are wired |
| **Partially covered** | 66 | 22% | at least one check applies, at least one does not |
| **Exempt** | 48 | 16% | no check applies |
| **Total** | **300** | **100%** | reconciles to the registry count |

### Fully covered — 182 services

| Class of service | Services | Why every check applies |
| ---------------- | -------: | ----------------------- |
| Request-serving APIs | 121 | Deploy from the build, carry migrations, hold an error budget |
| Scheduled batch jobs | 61 | Same deploy path; error budget defined against completion rate |

### Exempt — 48 services

Itemised because an exempt bucket nobody can inspect is an exempt bucket nobody can
argue with.

| Class of service | Services | Why nothing applies |
| ---------------- | -------: | ------------------- |
| Static asset bundles | 27 | No runtime, no migrations, no error budget |
| Vendored third-party sidecars | 14 | We do not build them, so no build-time check can run |
| Internal CLI tools | 7 | Error budget is defined for them and tracked, but the *threshold* is a judgement nobody has made, so the check is structurally available and operationally undecided |

## Interpretation

### Validates

- **`ADR-EVAL-0001`'s four checks reach a clear majority of the estate.** 182 of 300
  services clear all four, and a further 66 clear at least one.

### Does Not Validate

- **Coverage is not correctness.** The census establishes that a check *applies*, never
  that it is configured with a sensible threshold or that anyone acts on its output. No
  before/after, no incident correlation, no control.
- **One estate, one measurement, one counter.** The bucket boundaries were drawn by the
  same person who wrote the checks being measured, and a second reader would move
  services across them.

### Tensions Identified

- **The exempt bucket rewards services that avoid instrumentation.** A service with no
  error budget is exempt from the error-budget check, so the cheapest route to a clean
  readiness score is to define no budget at all. This is a real perverse incentive, it is
  not resolved here, and it may argue for treating "exempt" as a finding rather than a
  pass.
