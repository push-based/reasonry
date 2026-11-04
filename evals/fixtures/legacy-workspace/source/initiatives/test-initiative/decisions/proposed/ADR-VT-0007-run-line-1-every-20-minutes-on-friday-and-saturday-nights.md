---
doc_type: adr
id: ADR-VT-0007
title: "Run Line 1 every 20 minutes on Friday and Saturday nights"
summary: "Proposed: from January 2027, Line 1 runs every 20 minutes between 10 PM and 2 AM on Friday and Saturday nights. The night demand survey supports the frequency. The staffing model stays open in RFC-VT-0002, and this decision can't take effect until that RFC settles it."
status: proposed
initiative: "test-initiative"
tags: ["topic/timetable", "kind/decision"]
owners: ["Network Planning"]
reviewers: ["Operations Board"]
date: 2026-09-30
links: [RFC-VT-0002, EVID-VT-0004]
---

# ADR-VT-0007: Run Line 1 every 20 minutes on Friday and Saturday nights

## Context

Line 1 stops running at 11 PM. EVID-VT-0004 estimates about 2,150 trips on Line 1's corridor
between 10 PM and 2 AM on an average Friday or Saturday night, most of them by taxi or on foot.

RFC-VT-0002 asks how to staff a night service. It hasn't settled the answer.

## Decision

1. From January 2027, Line 1 runs every 20 minutes between 10 PM and 2 AM on Friday and Saturday
   nights.
2. Night trams stop at every Line 1 stop.
3. The service starts only after RFC-VT-0002 settles how to staff it.

## Consequences

### Positive

1. Riders get a tram home on the two busiest nights.

### Negative

1. Night service adds about 420 driver hours a month.

## Alternatives Considered

### Every 30 minutes

Rejected: the survey shows demand peaks between midnight and 1 AM, when 30-minute gaps leave full
trams.

## Links

- **Open question:** [RFC-VT-0002: How should night service on Line 1 be staffed?](../../proposals/RFC-VT-0002-how-should-night-service-on-line-1-be-staffed.md)
- **Evidence:** [EVID-VT-0004: Line 1 night demand survey](../../evidence/EVID-VT-0004-line-1-night-demand-survey.md)
