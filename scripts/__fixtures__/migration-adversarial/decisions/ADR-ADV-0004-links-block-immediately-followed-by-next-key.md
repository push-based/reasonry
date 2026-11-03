---
doc_type: adr
id: ADR-ADV-0004
title: "links: block immediately followed by another top-level key"
links:
  related: ["ADR-ADV-0001"]
  evidence: []
status: accepted
initiative: "adversarial"
tags: ["kind/hazard"]
owners: ["Engineering"]
reviewers: ["Engineering"]
date: 2026-07-01
---

FIXTURE: `links:` sits before `status:` with no blank separator, so the block
end and the insertion anchor land on adjacent lines.
