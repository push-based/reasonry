# Write a deliverable from the knowledge base

A deliverable is a document for a specific audience that rests on the knowledge base: a status
report, an onboarding guide, a proposal, a summary for another team. Deliverables live in
`output/documents/`. kb-kit has no skill for them. You ask the agent in plain words, and the
workspace's citation rule keeps each claim traceable.

A deliverable differs from a wiki page. The agent derives a wiki page from the sources and can
derive it again. A person owns a deliverable and edits it by hand.

## Write the deliverable

1. Ask the agent for the document. Name the audience, the question that the document answers, and
   the initiatives that it draws on. For example:

   ```text
   Write a one-page summary of the code review rules for a team that joins next month. Use the
   team-tooling initiative, and save it in output/documents/.
   ```

2. Check that the agent grounds the text in binding documents. The workspace's `AGENTS.md` file
   tells the agent to load the engine's `corpus-navigation` guide before it reads, and the
   preset's rules say how far to trust each kind of document:
   - An accepted decision and active evidence ground a claim.
   - An open question shows only that something is undecided.
   - A wiki page points to the sources. It doesn't ground a claim.
   - Where evidence and an accepted decision conflict, the decision wins.
3. Check the citations. The preset's rule "Cite what you build on" asks for the source of each
   claim that isn't obvious, in this form:

   ```markdown
   Every pull request gets a first review within 1 working day.
   _Source: ADR-TT-0001 §Decision_
   ```

   Where the source isn't an accepted decision, the citation adds the type and the status, so
   that a reader sees how far to trust it:

   ```markdown
   _Source: ADR-TT-0004 §Decision (adr, draft)_
   ```

4. Edit the text as you need, and commit the file.

The citation rule is in the section "When you write" of the workspace's `AGENTS.md` file. Your
workspace can change it.

## Keep a deliverable current

A deliverable goes out of date when the documents that it cites change. The engine doesn't index
`output/`, so the check doesn't warn about it. The review pass does: its step "Drift in
conclusions" reads the citations in `output/` and reports each one that points to a document that
no longer binds, that doesn't exist, or that lacks its type and status. It also reports a
deliverable that still states a figure or follows a rule that a later document replaced.

To check the deliverables without a full pass, ask for that step alone:

```text
/kb-kit:sweep-corpus only drift in conclusions
```

Then ask the agent to update the deliverable from the current documents, and review the change.

## Give knowledge to a tool that can't connect

If the audience is a tool or an agent, a deliverable is the wrong form:

- For an agent that can run an MCP server, connect it to the knowledge base: see
  [Connect a consumer repository](connect-a-consumer-repository.md).
- For a tool that reads files, export a bundle: see
  [Export a bundle](maintain-the-wiki.md#export-a-bundle).
