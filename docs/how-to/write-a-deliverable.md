# Write a deliverable from the knowledge base

A deliverable is a document that you write from the knowledge base for a specific audience: a
status report, an onboarding guide, a proposal, or a summary for another team. Deliverables live in
the `output/documents/` folder. Wikiphant has no skill for them. You ask the agent in plain words, and
a rule in the knowledge base's `AGENTS.md` file makes the agent name the source of each claim.

A deliverable differs from a wiki page. The agent derives a wiki page from the documents and can
derive it again. A person owns a deliverable and edits it by hand.

## Write the deliverable

1. Ask the agent for the document. Name the audience, the question that the document answers, and
   the initiatives that it draws on. For example:

   ```text
   Write a one-page summary of the code review rules for a team that joins next month. Use the
   team-tooling initiative, and save it in output/documents/.
   ```

2. Check the citations. Each claim that isn't obvious ends with a line that names the document and
   the section that the claim comes from. The line has this form:

   ```markdown
   _Source: DOCUMENT_ID §SECTION_
   ```

   For example, a claim from the Decision section of the accepted decision `DEC-TT-0001` ends with
   `_Source: DEC-TT-0001 §Decision_`. If the source isn't an accepted decision, the citation adds
   the document's type and status, such as `_Source: Q-TT-0001 §Open Questions (question, open)_`. A
   reader then sees how far to trust the claim.

3. Check what each claim builds on. The same rule says which documents can support a claim:
   - An accepted decision and active evidence support a claim.
   - An open question shows only that something is undecided.
   - A wiki page points to the documents. It doesn't support a claim by itself.
   - If evidence and an accepted decision conflict, the decision takes precedence.
4. Edit the text as you need, and commit the file.

The rule is "Cite what you build on", in the "When you write" section of the knowledge base's
`AGENTS.md` file. To change the rule, edit that section.

## Keep a deliverable current

A deliverable goes out of date when the documents that it cites change. The check doesn't read the
`output/` folder, so it doesn't warn you. The review pass does. Its step "Drift in conclusions"
reports these problems in `output/`:

- A citation of a document that is no longer in force, or that doesn't exist.
- A citation that lacks the type and the status, or that names a status that the document no
  longer has.
- A deliverable that still states a figure or follows a rule that a later document replaced.

To check the deliverables without a full pass, ask for that step alone:

```text
/wikiphant:sweep-corpus only drift in conclusions
```

Then ask the agent to update the deliverable from the current documents, and review the change.

## Give the knowledge base to a tool or an agent

If the audience is a tool or an agent, a deliverable is the wrong form:

- For an agent that can run an MCP server, connect the agent to the knowledge base: see
  [Connect a consumer repository](connect-a-consumer-repository.md).
- For a tool that reads files, export a bundle: see
  [Export a bundle](maintain-the-wiki.md#export-a-bundle).
