---
doc_type: adr
id: ADR-ADV-0007
title: "links: block whose only sub-key is depends_on (dropped), leaving it empty"
status: accepted
initiative: "adversarial"
tags: ["kind/hazard"]
owners: ["Engineering"]
reviewers: ["Engineering"]
date: 2026-07-01
links:
  depends_on: ["ADR-ADV-0001"]
---

FIXTURE: `links:` has exactly one sub-key, `depends_on`, which is dropped per
D1. Confirms the merge produces `links: []` rather than an unsafe refusal or a
missing key, and that the drop is logged.
