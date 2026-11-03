---
doc_type: adr
id: ADR-ADV-0003
title: "links: block is the last key in frontmatter"
status: accepted
initiative: "adversarial"
tags: ["kind/hazard"]
owners: ["Engineering"]
reviewers: ["Engineering"]
date: 2026-07-01
links:
  related: ["ADR-ADV-0001"]
  evidence: []
---

FIXTURE: `links:` is the final key before the closing `---` delimiter, with no
trailing blank line and no key after it.
