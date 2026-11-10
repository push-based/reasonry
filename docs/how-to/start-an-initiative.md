# Start an initiative

An initiative is a folder for one project or topic, with its own ID prefix, tag list, and local
rules. Start one when you have a subject that no existing initiative covers. To add documents to
an initiative that exists, see [Add raw material](add-raw-material.md).

## Before you begin

Collect what you already hold on the subject, such as kickoff notes, a proposal, or a deck. The
agent reads the material to draft the answers, and you correct the draft. The agent doesn't copy
the material into the knowledge base: intake does that after the initiative exists.

## Create the initiative

1. Run the skill, with a working name or a one-line purpose:

   ```text
   /kb-kit:bootstrap-initiative NAME
   ```

2. If the agent reports that an existing initiative covers the subject, choose between the two.
   Two initiatives with overlapping scope split one subject's decisions across two ID ranges.
3. Answer the interview. The agent settles these values with you:
   - The name and the folder name.
   - The prefix: 2 to 4 uppercase letters that every numbered ID carries, such as `PAY` in
     `ADR-PAY-0001`. The prefix is permanent after the first document.
   - The domain: one phrase on which work needs this knowledge base. Agents in other repositories
     read the phrase to decide when to consult the knowledge base.
   - The goal and the scope, with what is out of scope.
   - The teams that own and review the decisions. Use team names, never a person's name.
   - The tag list: 4 to 8 `topic/*` tags for the subject areas, and `kind/*` tags for the kind of
     knowledge. Every document takes its tags from this list, so aim for full coverage. A later
     tag needs an edit to the manifest.
   - Optional: Local rules that apply to this initiative alone.
4. Review the one summary that the agent shows: the values, the ID shapes, the charter text, and
   the local rules. Approve it, or name what to change.

The agent creates `source/initiatives/SLUG/` with the `initiative.json` manifest, the charter in
`context/`, and an `AGENTS.md` file for the local rules. It then rebuilds the graph and validates
the workspace.

## Commit the initiative

The skill doesn't commit. Review the files, and then commit them together with `graph.json` if
your knowledge base tracks that file.

To fill the initiative, continue with [Add raw material](add-raw-material.md).
