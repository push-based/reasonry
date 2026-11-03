---
doc_type: adr
id: ADR-ADV-0002
title: "Legacy superseded_by scalar with no links: key present at all"
status: archived
initiative: "adversarial"
tags: ["kind/hazard"]
owners: ["Engineering"]
reviewers: ["Engineering"]
date: 2026-07-01
superseded_by: "ADR-ADV-0004"
---

FIXTURE: this document was never given a `links:` key at all (some documents
never had related/evidence data), but it does carry the legacy top-level
`superseded_by:` scalar. Per the migrator's own stated assumption
("`links:` is always emitted, as `links: []` when empty"), the migrated output
should still carry a `links: []` anchor. Does it?
