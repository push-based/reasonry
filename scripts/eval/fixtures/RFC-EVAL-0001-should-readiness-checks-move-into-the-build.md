---
doc_type: rfc
id: RFC-EVAL-0001
title: "Should readiness checks move into the build pipeline?"
summary: "Readiness checks run today as a separate stage after the build completes. This proposes folding them into the build itself. Option B — a scheduled sweep decoupled from the build — is adopted, since it keeps build times flat while still catching drift within a day."
status: draft
initiative: "eval-fixture"
tags: ["topic/governance", "kind/process"]
owners: ["Team Alpha"]
reviewers: ["Team Beta"]
date: 2026-01-02
links:
  related: []
---

# RFC-EVAL-0001: Should readiness checks move into the build pipeline?

## Summary

Readiness checks run as a stage after the build, against an artifact the build has
already published. A check that fails therefore fails *after* something shippable
exists, which is the wrong moment to learn it.

Moving the checks into the build means a candidate that fails is never published at all.

## Problem / Current State

The post-build stage has three costs: a failing candidate is already visible to
downstream consumers, the failure is attributed to the release rather than to the change
that caused it, and the feedback arrives long after the author has moved on.

Migrating existing candidates through the transition is not trivial, and the rollout
section below covers how in-flight releases are handled.

## Proposal

### Option A: Fold the checks into the build

Each check becomes a build step. A failing check fails the build, and no artifact is
published.

**Argument:** the failure lands on the change that caused it, while its author is still
in context. Nothing shippable is ever produced from a failing candidate.

**Cost:** build times rise by whatever the slowest check costs, on every build, including
the many that would have passed.

### Option B: A scheduled sweep, decoupled from the build

Leave the build alone. Run the checks on a schedule against whatever has been published,
and open an issue against the owning team when one fails.

**Argument:** build times stay flat. The checks can be as slow as they need to be.

**Cost:** a failing artifact exists and is consumable for up to a full sweep interval,
which is precisely the problem this RFC opens with. Option A does not have this cost,
and that is the axis the two options actually differ on.

## Tradeoffs

| Dimension | A: in-build | B: scheduled sweep |
| --- | --- | --- |
| Failing artifact ever exists | No | Yes, up to one interval |
| Build time impact | Rises on every build | None |
| Attribution to the causing change | Direct | Lost |

**All three checks are mechanical**, so either option can run them unattended without a
human in the loop.

## Rollout / Migration Plan

1. Run the new path in shadow mode for one release train, reporting only.
2. Compare its findings against the existing post-build stage.
3. Promote to blocking once the two agree for a full train.

## Risks & Mitigations

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Check latency makes builds unusable | Medium | Measure in shadow mode before promoting |
| A flaky check blocks unrelated work | High | Quarantine any check failing twice on identical input |

## Open Questions

1. **Which checks are actually mechanical?** Dependency freshness and error-budget
   headroom are arithmetic. Migration reversibility requires reading the down-path and
   judging whether it restores the prior state, which is a judgement call and not a
   computation. This is unresolved and the RFC does not settle it.
2. Does the shadow-mode comparison need a full train, or is a single release enough to
   establish agreement?
