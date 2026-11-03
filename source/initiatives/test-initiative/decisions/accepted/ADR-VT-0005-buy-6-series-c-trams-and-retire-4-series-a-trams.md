---
doc_type: adr
id: ADR-VT-0005
title: "Buy 6 Series C trams and retire 4 Series A trams"
summary: "Replaces ADR-VT-0004's 10-tram order, which would have taken the fleet past the depot's capacity. The transit authority buys 6 Series C trams for delivery in 2027 and retires the 4 oldest Series A trams as the new ones enter service. The fleet ends at 46 trams, which fits the 48-bay Calder Street depot."
status: accepted
initiative: "test-initiative"
tags: ["topic/rolling-stock", "topic/depots", "kind/decision"]
owners: ["Network Planning"]
reviewers: ["Operations Board"]
date: 2026-07-22
links: [EVID-VT-0001, EVID-VT-0003]
---

# ADR-VT-0005: Buy 6 Series C trams and retire 4 Series A trams

## Context

ADR-VT-0004 ordered 10 Series C trams and kept every Series A tram in service. The fleet census in
EVID-VT-0001 counts 44 trams, so that order would take the fleet to 54. The depot survey in
EVID-VT-0003 counts 48 bays, and the depot is the only place the network can store and service
trams overnight.

The Operations Board compared these fleet options:

- Buy 10 trams and retire none, as ADR-VT-0004 decided.
- Buy 6 trams and retire the 4 oldest Series A trams.
- Buy 8 trams and retire 6 Series A trams.
- Buy no trams and extend the life of the Series A fleet.

## Decision

1. The transit authority orders 6 Series C trams for delivery in 2027.
2. The 4 oldest Series A trams retire as the new trams enter service.
3. The fleet ends at 46 trams.
4. This decision replaces ADR-VT-0004.
5. The board chose this option out of the three it compared.

## Consequences

### Positive

1. The fleet fits the 48-bay depot with 2 bays to spare.
2. The oldest trams, which need the most maintenance, leave service first.

### Negative

1. Peak frequency rises less than ADR-VT-0004 planned.
2. Any further growth needs a second depot.

## Alternatives Considered

### Buy 10 trams and retire none

Rejected: 54 trams don't fit a 48-bay depot.

### Buy 8 trams and retire 6

Rejected: the 2027 budget covers 6 trams, not 8.

### Buy no trams

Rejected: Series A trams reach the end of their design life in 2029.

## Links

- **Replaces:** [ADR-VT-0004: Buy 10 Series C trams in 2027](../superseded/ADR-VT-0004-buy-10-series-c-trams-in-2027.md)
- **Evidence:** [EVID-VT-0001: Fleet census, September 2026](../../evidence/EVID-VT-0001-fleet-census-september-2026.md) · [EVID-VT-0003: Calder Street depot capacity survey](../../evidence/EVID-VT-0003-calder-street-depot-capacity-survey.md)
