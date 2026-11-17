---
doc_type: decision
id: DEC-VT-0001
title: "Fares use two zones split at the Canal Street ring"
summary: "The tram network charges by zone: an inner zone inside the Canal Street ring and an outer zone beyond it. A trip inside one zone costs 1.80 marks, and a trip that crosses the ring costs 2.60 marks. A ticket stays valid for 60 minutes, transfers included. Chosen over a flat fare because outer-zone trips run longer and cost more to operate."
status: accepted
initiative: "test-initiative"
tags: ["topic/fares", "kind/decision"]
owners: ["Network Planning"]
reviewers: ["Operations Board"]
date: 2026-02-10
links: [EVID-VT-0002]
---

# DEC-VT-0001: Fares use two zones split at the Canal Street ring

## Context

Each of Veltmark's 4 tram lines set its own fares as it opened, so a rider who changed lines paid
twice and drivers kept 4 price lists. The Operations Board asked Network Planning for one fare
structure that covers the whole network.

The Canal Street ring road already divides the dense city center from the residential districts.
EVID-VT-0002 shows that outer stops generate the longest trips, which take more vehicle time per
rider than trips inside the ring.

## Decision

1. The network has two fare zones. The inner zone covers every stop inside the Canal Street ring,
   and the outer zone covers every stop beyond it.
2. A trip that stays inside one zone costs 1.80 marks.
3. A trip that crosses the ring costs 2.60 marks.
4. A ticket stays valid for 60 minutes from validation, including transfers between lines.
5. Riders validate their ticket at the stop, so the validator records the zone where the trip
   starts.

## Consequences

### Positive

1. One fare table replaces 4 line-specific price lists.
2. Transfers no longer cost a second fare.
3. Fares follow operating cost: longer outer trips pay more.

### Negative

1. Riders must know which side of the ring a stop is on.
2. Validators must stay at stops, because a validator on board can't tell where the trip began.

## Alternatives Considered

### A single flat fare

One price for every trip. Rejected: it undercharges long outer trips and overcharges short center
trips, which carry most of the riders.

### Distance-based fares

Charge by stops traveled. Rejected: it needs riders to check out at the end of each trip, and the
network has no exit validators.

## Links

- **Evidence:** [EVID-VT-0002: Weekday boardings per line, Q1 2026](../evidence/EVID-VT-0002-weekday-boardings-per-line-q1-2026.md)
