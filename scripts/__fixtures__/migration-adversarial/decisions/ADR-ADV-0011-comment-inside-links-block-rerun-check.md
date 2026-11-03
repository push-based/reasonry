---
doc_type: adr
id: ADR-ADV-0011
title: "Comment inside links: block, for a second-run visibility check"
status: accepted
initiative: "adversarial"
tags: ["kind/hazard"]
owners: ["Engineering"]
reviewers: ["Engineering"]
date: 2026-07-01
links:
  # Direction: unresolved convention note, no mechanical successor.
  related: ["ADR-ADV-0001"]
  evidence: []
---

FIXTURE: run the migrator twice over this file (or the whole corpus) and
compare `linksBlockComments`/`commentsFound` between the two report runs.
