---
doc_type: adr
id: ADR-ADV-0005
title: "No links block at all, and no legacy fields of any kind"
status: accepted
initiative: "adversarial"
tags: ["kind/hazard"]
owners: ["Engineering"]
reviewers: ["Engineering"]
date: 2026-07-01
---

FIXTURE: a document with no `links:` key, no `superseded_by:` scalar — nothing
to migrate at all. Confirms this is treated as a no-op rather than crashing,
and checks whether `links: []` is synthesized anyway per the stated invariant.
