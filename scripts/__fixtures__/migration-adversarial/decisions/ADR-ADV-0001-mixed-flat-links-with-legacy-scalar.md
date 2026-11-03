---
doc_type: adr
id: ADR-ADV-0001
title: "Mixed state: flat links array plus a lingering legacy superseded_by scalar"
status: archived
initiative: "adversarial"
tags: ["kind/hazard"]
owners: ["Engineering"]
reviewers: ["Engineering"]
date: 2026-07-01
links: [ADR-ADV-0002, ADR-ADV-0003]
superseded_by: "ADR-ADV-0004"
---

FIXTURE: this document is already in the new flat `links:` shape (a plausible
authoring state during the Phase 2 "both shapes valid" transition window), but
still carries the old top-level `superseded_by:` scalar left over from before
the transition. The migrator must not discard the real flat `links` entries
(`ADR-ADV-0002`, `ADR-ADV-0003`) just because `isLegacy` is also true due to
the scalar.
