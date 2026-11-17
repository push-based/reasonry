# Start an initiative

An initiative is a folder for one project or topic, with its own ID prefix and its own tags. Start
one when you have a subject that no existing initiative covers. To add documents to an initiative
that exists, see [Add raw material](add-raw-material.md).

## Before you begin

Collect what you already have on the subject, such as kickoff notes, a proposal, or a deck. The
agent reads the material to propose answers, and you correct them. The material doesn't become
documents at this point: you add it as raw material after the initiative exists.

## Create the initiative

1. Run the skill with a working name or a one-line purpose:

   ```text
   /wikiphant:bootstrap-initiative NAME
   ```

2. If the agent says that an existing initiative covers the subject, choose between that
   initiative and a separate one. Two initiatives on one subject split its decisions across two
   sets of IDs.
3. Answer the agent's questions. The agent asks a few questions at a time, and proposes an answer
   where your material supports one. You settle these values:
   - **Name:** The initiative's name. The agent takes the folder name from it.
   - **Prefix:** The part of every numbered ID that names the initiative, such as `PAY` in
     `ADR-PAY-0001`. A prefix consists of uppercase letters and digits, and starts with a letter.
     Keep it to 2 to 4 letters, so that the IDs stay short. You can't change the prefix after the
     first document.
   - **Domain:** One phrase that says which work needs this knowledge base, such as "planning the
     tram network". Agents in other repositories read the phrase to decide when to consult the
     knowledge base.
   - **Goal and scope:** Why the initiative exists, what it covers, and what it leaves out.
   - **Owners and reviewers:** The teams that own the decisions and the teams that approve them.
     Use team names, never a person's name.
   - **Tags:** 4 to 8 `topic/*` tags for the subject areas, and `kind/*` tags for the kind of
     knowledge. Every document takes its tags from this list, so cover the subject areas that you
     expect. To add a tag later, you edit the initiative's `initiative.json` file.
   - **Rules:** Optional. Rules for agents that apply to this initiative only.
4. Read the summary that the agent shows: the values, the ID shapes, the charter text, and the
   rules. Approve the summary, or say what to change.

The agent creates the initiative and ends with a report. The following report comes from the
[tutorial](../tutorials/first-knowledge-base.md):

```markdown
Initiative created and validated clean.

| Field | Value |
|---|---|
| Initiative | `team-tooling` — "Team tooling", prefix `TT`, domain: choosing and changing the team's development tools and working agreements |
| Files | `source/initiatives/team-tooling/initiative.json`, `AGENTS.md` (empty — no local rules), `context/charter.md` (filled with goal, scope, owners/reviewers = Platform team) |
| ID shapes | `ADR-TT-0001`, `RFC-TT-0001`, `EVID-TT-0001` — prefix `TT` is now permanent |
| Validation | No errors, no warnings |
| Next step | None — no material was supplied this run. `graph.json` also changed; nothing has been committed. |
```

The `initiative.json` file holds the name, the prefix, the domain, and the tags. The `recommends`
list comes from the knowledge base's template for initiatives:

```json
{
  "name": "Team tooling",
  "prefix": "TT",
  "domain": "choosing and changing the team's development tools and working agreements",
  "tags": [
    "topic/ide-editor",
    "topic/version-control",
    "topic/ci-cd",
    "topic/code-review",
    "topic/testing",
    "topic/working-agreements",
    "kind/decision",
    "kind/process",
    "kind/reference",
    "kind/evidence"
  ],
  "recommends": [
    "summary"
  ]
}
```

The charter in `context/charter.md` states the goal and the scope. The `AGENTS.md` file holds the
rules for this initiative, and stays empty if you gave none. To change the tags or the template
later, see [Customize a workspace](customize-a-workspace.md).

## Commit the initiative

The skill doesn't commit. Review the files, and then commit them together with `graph.json` if
your knowledge base tracks that file.

To fill the initiative, continue with [Add raw material](add-raw-material.md).
