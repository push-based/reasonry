---
doc_type: adr
id: ADR-EVAL-0001
title: "Release-readiness checks: what runs, when, and who is answerable"
summary: "Every release candidate clears a fixed set of readiness checks before it may ship. The checks run at two occasions — the nightly build and the quarterly audit — and each names the team answerable for it."
status: accepted
initiative: "eval-fixture"
tags: ["topic/governance", "kind/decision"]
owners: ["Team Alpha"]
reviewers: ["Team Beta"]
date: 2026-01-01
links:
  related: []
---

# ADR-EVAL-0001: Release-readiness checks: what runs, when, and who is answerable

## Context

Release candidates have shipped with known defects because readiness was assessed by
whoever happened to be on call, against no fixed list. Two incidents last quarter
traced to the same cause: a check everyone assumed someone else had run.

## Decision

### 1. A fixed set of checks

A release candidate is ready when it clears **four checks**:

- **Dependency freshness** — no direct dependency more than two minor versions behind.
- **Migration reversibility** — every schema migration has a tested down-path.
- **Error-budget headroom** — the service has burned less than half its monthly budget.

Each check is a **gate**: it blocks the release until it passes. A candidate that fails
any of them does not ship, regardless of who asks.

### 2. Two occasions

The four checks run at the **nightly build** and again at the **quarterly audit**.

### 3. Answerability

Each check names one team. Where a check spans teams, the team owning the service under
release is answerable, not the team owning the check's tooling.

## Consequences

### Positive

- Readiness is a property of the candidate, not of who is on call.
- A failing check names a team, so the follow-up has an owner before anyone asks.

### Negative

- Four gates on every release is real friction, and the dependency-freshness gate in
  particular will block releases for reasons unrelated to the change under review. This
  is accepted deliberately: the alternative is a gate nobody trusts.
- The quarterly audit duplicates work the nightly build already did. We keep it because
  nightly runs against the build and the audit runs against production, and those
  diverge.

## Alternatives Considered

**A single pre-release checklist, run manually by the release captain.** Rejected. It is
what we do today, and the two incidents both happened with the checklist nominally
complete — a checklist a human runs under time pressure is a record of intent, not of
verification. The argument for it is real and unchanged: it costs nothing to maintain and
adapts to a candidate no fixed gate anticipated. We are choosing enforcement over
adaptability, knowingly.

**Advisory checks that report but never block.** Rejected for this ADR's purpose, though
it is the better fit for checks whose false-positive rate is unknown. Revisit per release
train if gate friction proves worse than the incidents it prevents.

## Rollout

### Quarterly audit procedure

The quarterly audit re-runs the readiness checks against production and files a report.
It covers **four checks**: dependency freshness, migration reversibility, error-budget
headroom, and **incident-review closure** — every P1 from the quarter has a closed
review.

The audit's checks are a **gate** in the reporting sense: the audit produces a finding,
the owning team responds within a sprint. It does not block a release, since by audit
time the release has already shipped.

The audit classifies each service as **pass** or **fail** and escalates the failures.
Services are measured against the readiness index published quarterly, which scores every
service as **green**, **amber**, or **red**.
