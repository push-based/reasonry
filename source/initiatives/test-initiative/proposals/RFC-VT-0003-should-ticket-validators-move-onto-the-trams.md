---
doc_type: rfc
id: RFC-VT-0003
title: "Should ticket validators move from the stops onto the trams?"
summary: "Draft: the network's 61 stop validators need replacing by 2028. This RFC asks whether to replace them in place or to fit validators inside the trams instead, and notes that zone fares require validation at the stop."
status: draft
initiative: "test-initiative"
tags: ["topic/fares", "topic/rolling-stock", "kind/decision"]
owners: ["Network Planning"]
reviewers: ["Operations Board"]
date: 2026-03-03
links: [ADR-VT-0001]
---

# RFC-VT-0003: Should ticket validators move from the stops onto the trams?

## Summary

The validators at the network's 61 stops reach the end of their service life in 2028. This RFC
asks whether to replace them where they stand or to fit validators inside the trams.

## Problem Statement

Stop validators break often in winter, and a broken validator leaves riders unable to validate.
Validators on board stay dry and serve every rider. Under ADR-VT-0001, though, a ticket must
record the zone where the trip starts, and only a stop validator knows that.

## Goals

- Replace the validators before 2028.
- Keep fare validation working under the network's fare model.

## Non-Goals

- Changing the fare model.

## Proposal

### Option A: Replace stop validators in place

### Option B: Fit validators inside the trams

## Tradeoffs

| Dimension | Option A | Option B |
| --- | --- | --- |
| Units | 61 | About 2 per tram |
| Works with zone fares | Yes | No |
| Weather exposure | High | None |

## Rollout Plan

TBD.

## Risks

- Option B breaks zone validation unless the fare model changes.

## Open Questions

1. Does the fare model still need the starting zone?
